import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {
  RUN_REG_KEY,
  RUN_REG_VALUE,
  WATCHER_VERSION,
  detectAntigravityAppPids,
  getLifecycleState,
  parseTasklistVisiblePids,
  readLifecycleConfig,
  setLifecycleEnabled,
  startWatcher,
  writeLifecycleConfig,
  writePidFile,
} = require('../electron/lifecycleManager.cjs');
const { evaluateWatcherTick } = require('../scripts/agy-pet-watcher.cjs');

// 1. parseTasklistVisiblePids tests (English, Chinese, commas in titles, tray-hidden, no-match)
{
  const chineseActive = [
    '"Antigravity.exe","18240","Console","1","280,120 K","Running","DESKTOP\\User","0:01:23","桌宠 - Antigravity"',
    '"Antigravity.exe","18241","Console","1","45,000 K","Running","DESKTOP\\User","0:00:05","暂缺"',
  ].join('\r\n');
  const parsed1 = parseTasklistVisiblePids(chineseActive);
  assert.deepEqual(parsed1.allPids, [18240, 18241]);
  assert.deepEqual(parsed1.visibleWindowPids, [18240]);

  const englishTrayOnly = [
    '"Antigravity.exe","18240","Console","1","280,120 K","Running","DESKTOP\\User","0:01:23","N/A"',
    '"Antigravity.exe","18241","Console","1","45,000 K","Running","DESKTOP\\User","0:00:05","OleMainThreadWndName"',
  ].join('\r\n');
  const parsed2 = parseTasklistVisiblePids(englishTrayOnly);
  assert.deepEqual(parsed2.allPids, [18240, 18241]);
  assert.deepEqual(parsed2.visibleWindowPids, []);

  const titleWithComma =
    '"Antigravity IDE.exe","22001","Console","1","310,000 K","Running","DESKTOP\\User","0:02:10","src, main - Antigravity IDE"';
  const parsed3 = parseTasklistVisiblePids(titleWithComma);
  assert.deepEqual(parsed3.visibleWindowPids, [22001]);

  const noMatch = '信息: 没有运行的任务匹配指定标准。';
  assert.deepEqual(parseTasklistVisiblePids(noMatch).visibleWindowPids, []);
}

// 2. detectAntigravityAppPids with mocked execTasklist
{
  let scenario = 'active';
  const mockExecTasklist = async (args) => {
    const filter = args[args.length - 1];
    if (scenario === 'active' && filter.includes('Antigravity.exe')) {
      return '"Antigravity.exe","5001","Console","1","200,000 K","Running","PC\\U","0:00:30","Antigravity"';
    }
    if (scenario === 'trayOnly' && filter.includes('Antigravity.exe')) {
      return '"Antigravity.exe","5001","Console","1","120,000 K","Running","PC\\U","0:00:30","暂缺"';
    }
    return 'INFO: No tasks are running which match the specified criteria.';
  };

  assert.deepEqual(
    await detectAntigravityAppPids({ platform: 'win32', execTasklist: mockExecTasklist }),
    [5001]
  );

  scenario = 'trayOnly';
  assert.deepEqual(
    await detectAntigravityAppPids({ platform: 'win32', execTasklist: mockExecTasklist }),
    []
  );

  scenario = 'gone';
  assert.deepEqual(
    await detectAntigravityAppPids({ platform: 'win32', execTasklist: mockExecTasklist }),
    []
  );
}

// 3. evaluateWatcherTick state machine tests (including close-to-tray -> reopen-from-tray same PID)
{
  const initState = {
    lastLaunchedSig: '',
    seenAgyActive: false,
    offlineTicks: 0,
  };

  const disabledRes = evaluateWatcherTick(initState, {
    enabled: false,
    activeAgyPids: [1001],
    petPid: null,
  });
  assert.equal(disabledRes.action, 'exit');

  // Rising edge: Antigravity opens -> launch-pet
  const riseRes = evaluateWatcherTick(initState, {
    enabled: true,
    activeAgyPids: [1001],
    petPid: null,
  });
  assert.equal(riseRes.action, 'launch-pet');
  assert.equal(riseRes.nextState.lastLaunchedSig, '1001');
  assert.equal(riseRes.nextState.seenAgyActive, true);

  // Manual quit by user while same Antigravity PID stays open -> do NOT respawn
  const manualQuitRes = evaluateWatcherTick(riseRes.nextState, {
    enabled: true,
    activeAgyPids: [1001],
    petPid: null,
  });
  assert.equal(manualQuitRes.action, 'idle');

  // Brief 1-2 tick dip -> stay idle
  const dip1 = evaluateWatcherTick(manualQuitRes.nextState, {
    enabled: true,
    activeAgyPids: [],
    petPid: 2002,
    graceTicks: 3,
  });
  assert.equal(dip1.action, 'idle');
  assert.equal(dip1.nextState.offlineTicks, 1);

  const dip2 = evaluateWatcherTick(dip1.nextState, {
    enabled: true,
    activeAgyPids: [],
    petPid: 2002,
    graceTicks: 3,
  });
  assert.equal(dip2.action, 'idle');
  assert.equal(dip2.nextState.offlineTicks, 2);

  // 3rd consecutive offline tick (e.g. closed to tray or exited) -> stop-pet and reset lastLaunchedSig
  const fallRes = evaluateWatcherTick(dip2.nextState, {
    enabled: true,
    activeAgyPids: [],
    petPid: 2002,
    graceTicks: 3,
  });
  assert.equal(fallRes.action, 'stop-pet');
  assert.equal(fallRes.nextState.lastLaunchedSig, '');
  assert.equal(fallRes.nextState.seenAgyActive, false);

  // Reopen Antigravity from tray (even with same PID 1001) -> launches pet again!
  const reopenSamePid = evaluateWatcherTick(fallRes.nextState, {
    enabled: true,
    activeAgyPids: [1001],
    petPid: null,
  });
  assert.equal(reopenSamePid.action, 'launch-pet');
  assert.equal(reopenSamePid.nextState.lastLaunchedSig, '1001');
}

// 4. lifecycleManager config + mocked registry + v1->v2 watcher upgrade
{
  const tempStateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lifecycle-test-'));
  const fakeProjectRoot = 'C:\\fake\\project';
  const regCalls = [];
  let regPresent = false;
  let spawnedArgs = null;
  const killedPids = [];

  const mockRegRunner = (args) => {
    regCalls.push(args);
    const op = args[0];
    if (op === 'query') {
      if (!regPresent) throw new Error('Not found');
      return `    ${RUN_REG_VALUE}    REG_SZ    wscript.exe //B "${fakeProjectRoot}\\scripts\\run-agy-watcher.vbs"`;
    }
    if (op === 'add') {
      assert.equal(args[1], RUN_REG_KEY);
      assert.equal(args[3], RUN_REG_VALUE);
      regPresent = true;
      return 'The operation completed successfully.';
    }
    if (op === 'delete') {
      regPresent = false;
      return 'The operation completed successfully.';
    }
    throw new Error('Unexpected reg op');
  };

  try {
    assert.equal(readLifecycleConfig(tempStateDir).followAgyLifecycle, false);
    writeLifecycleConfig(tempStateDir, true);
    assert.equal(readLifecycleConfig(tempStateDir).followAgyLifecycle, true);

    // Seed an outdated v1 plain-PID watcher file
    const watcherPidFile = path.join(tempStateDir, 'agy-watcher.pid');
    writePidFile(watcherPidFile, 11111);

    const mockSpawn = (_bin, args) => {
      spawnedArgs = args;
      return { pid: 43210, unref() {} };
    };
    const mockAlive = (pid) =>
      (pid === 11111 && !killedPids.includes(11111)) ||
      (pid === 43210 && !killedPids.includes(43210));
    const mockKill = (pid) => {
      killedPids.push(pid);
    };

    // startWatcher must replace v1 watcher (11111) with v2 watcher (43210)
    const upgradeRes = startWatcher({
      projectRoot: fakeProjectRoot,
      stateDir: tempStateDir,
      spawnFn: mockSpawn,
      aliveCheck: mockAlive,
      killFn: mockKill,
    });
    assert.equal(upgradeRes.started, true);
    assert.equal(upgradeRes.pid, 43210);
    assert.deepEqual(killedPids, [11111]);
    assert.ok(JSON.parse(fs.readFileSync(watcherPidFile, 'utf8')).version === WATCHER_VERSION);

    const enabledState = setLifecycleEnabled(true, {
      projectRoot: fakeProjectRoot,
      stateDir: tempStateDir,
      platform: 'win32',
      regRunner: mockRegRunner,
      spawnFn: mockSpawn,
      aliveCheck: mockAlive,
      killFn: mockKill,
    });
    assert.equal(enabledState.enabled, true);
    assert.equal(enabledState.startupRegistered, true);
    assert.equal(enabledState.watcherRunning, true);
    assert.equal(enabledState.watcherPid, 43210);
    assert.ok(Array.isArray(spawnedArgs) && spawnedArgs.includes('--state-dir'));

    const fetched = getLifecycleState({
      projectRoot: fakeProjectRoot,
      stateDir: tempStateDir,
      platform: 'win32',
      regRunner: mockRegRunner,
      aliveCheck: mockAlive,
    });
    assert.equal(fetched.enabled, true);
    assert.equal(fetched.startupRegistered, true);

    const disabledState = setLifecycleEnabled(false, {
      projectRoot: fakeProjectRoot,
      stateDir: tempStateDir,
      platform: 'win32',
      regRunner: mockRegRunner,
      killFn: mockKill,
      aliveCheck: mockAlive,
    });
    assert.equal(disabledState.enabled, false);
    assert.equal(disabledState.startupRegistered, false);
    assert.equal(disabledState.watcherRunning, false);
    assert.ok(killedPids.includes(43210));
    assert.ok(regCalls.some((c) => c[0] === 'add'));
    assert.ok(regCalls.some((c) => c[0] === 'delete'));
  } finally {
    fs.rmSync(tempStateDir, { recursive: true, force: true });
  }
}

console.log('All agy-lifecycle unit tests passed!');
