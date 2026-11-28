const { execFile, execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { getActiveAgyPids } = require('./agyMonitor.cjs');

const execFileAsync = promisify(execFile);

const RUN_REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const RUN_REG_VALUE = 'CyberHajimiAgyWatcher';
const WATCHER_VERSION = 2;

const EMPTY_WINDOW_TITLES = new Set([
  '',
  'n/a',
  '暂缺',
  '不适用',
  'none',
  'olemainthreadwndname',
  'default ime',
  'msctfime ui',
]);

function resolveDefaultStateDir() {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'cyber-hajimi-pet');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'cyber-hajimi-pet');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdg, 'cyber-hajimi-pet');
}

function getLifecycleFile(stateDir = resolveDefaultStateDir()) {
  return path.join(stateDir, 'agy-lifecycle.json');
}

function getWatcherPidFile(stateDir = resolveDefaultStateDir()) {
  return path.join(stateDir, 'agy-watcher.pid');
}

function getPetPidFile(stateDir = resolveDefaultStateDir()) {
  return path.join(stateDir, 'pet-running.pid');
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function readLifecycleConfig(stateDir = resolveDefaultStateDir()) {
  try {
    const raw = fs.readFileSync(getLifecycleFile(stateDir), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      followAgyLifecycle: Boolean(parsed && parsed.followAgyLifecycle),
      updatedAt: Number(parsed && parsed.updatedAt) || 0,
    };
  } catch {
    return { followAgyLifecycle: false, updatedAt: 0 };
  }
}

function writeLifecycleConfig(stateDir = resolveDefaultStateDir(), enabled = false) {
  fs.mkdirSync(stateDir, { recursive: true });
  const data = {
    followAgyLifecycle: Boolean(enabled),
    updatedAt: Date.now(),
  };
  fs.writeFileSync(getLifecycleFile(stateDir), JSON.stringify(data, null, 2), 'utf8');
  return data;
}

function parsePidRecord(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const pid = Number(parsed && parsed.pid);
      const version = Number(parsed && parsed.version) || 1;
      if (Number.isInteger(pid) && pid > 0) {
        return { pid, version };
      }
    } catch {
      return null;
    }
  }
  const pid = Number(trimmed);
  if (Number.isInteger(pid) && pid > 0) {
    return { pid, version: 1 };
  }
  return null;
}

function writePidFile(filePath, pid) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, String(pid), 'utf8');
  } catch {
    // ignore pid write errors
  }
}

function writeWatcherInfo(filePath, pid, version = WATCHER_VERSION) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify({ pid, version }), 'utf8');
  } catch {
    // ignore pid write errors
  }
}

function readWatcherInfo(filePath, aliveCheck = isPidAlive) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const rec = parsePidRecord(raw);
    if (rec && aliveCheck(rec.pid)) {
      return rec;
    }
  } catch {
    // ignore missing/invalid pid file
  }
  return null;
}

function readLivePid(filePath, aliveCheck = isPidAlive) {
  const rec = readWatcherInfo(filePath, aliveCheck);
  return rec ? rec.pid : null;
}

function removePidFile(filePath, expectedPid = null) {
  try {
    if (expectedPid !== null) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const rec = parsePidRecord(raw);
      if (!rec || rec.pid !== expectedPid) return;
    }
    fs.unlinkSync(filePath);
  } catch {
    // ignore missing file
  }
}

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function parseTasklistVisiblePids(stdout) {
  const allPidsSet = new Set();
  const visibleSet = new Set();
  if (typeof stdout !== 'string' || !stdout.trim()) {
    return { allPids: [], visibleWindowPids: [] };
  }

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 9) continue;

    const imageName = String(cols[0] || '').trim();
    if (!/^antigravity(?:\s+ide)?\.exe$/i.test(imageName)) continue;

    const pid = Number(String(cols[1] || '').trim());
    if (!Number.isInteger(pid) || pid <= 0) continue;
    allPidsSet.add(pid);

    const windowTitle = String(cols[8] || '').trim();
    const lowered = windowTitle.toLowerCase();
    if (EMPTY_WINDOW_TITLES.has(lowered)) continue;
    if (/^(?:GDI\+ Window|CicMarshalWnd|MSCTFIME)/i.test(windowTitle)) continue;

    visibleSet.add(pid);
  }

  return {
    allPids: Array.from(allPidsSet).sort((a, b) => a - b),
    visibleWindowPids: Array.from(visibleSet).sort((a, b) => a - b),
  };
}

async function defaultExecTasklist(args) {
  const { stdout } = await execFileAsync('tasklist.exe', args, {
    windowsHide: true,
    timeout: 3000,
    maxBuffer: 1024 * 1024,
  });
  return stdout;
}

async function detectAntigravityAppPids(options = {}) {
  const platform = options.platform || process.platform;
  if (platform !== 'win32') {
    return getActiveAgyPids(options.daemonDirs);
  }

  const execTasklist = options.execTasklist || defaultExecTasklist;
  const queries = [
    ['/V', '/FO', 'CSV', '/NH', '/FI', 'IMAGENAME eq Antigravity.exe'],
    ['/V', '/FO', 'CSV', '/NH', '/FI', 'IMAGENAME eq Antigravity IDE.exe'],
  ];

  const results = await Promise.allSettled(queries.map((q) => execTasklist(q)));
  const visiblePids = new Set();

  for (const res of results) {
    if (res.status !== 'fulfilled' || typeof res.value !== 'string') continue;
    const parsed = parseTasklistVisiblePids(res.value);
    for (const pid of parsed.visibleWindowPids) {
      visiblePids.add(pid);
    }
  }

  return Array.from(visiblePids).sort((a, b) => a - b);
}

function resolveElectronBinary(projectRoot) {
  const candidates =
    process.platform === 'win32'
      ? [path.join(projectRoot, 'node_modules', 'electron', 'dist', 'electron.exe')]
      : [
          path.join(projectRoot, 'node_modules', '.bin', 'electron'),
          path.join(projectRoot, 'node_modules', 'electron', 'dist', 'electron'),
        ];
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return cand;
  }
  return process.execPath;
}

function defaultRegRunner(args) {
  return execFileSync('reg.exe', args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
}

function buildStartupCommand(projectRoot) {
  const vbsPath = path.join(projectRoot, 'scripts', 'run-agy-watcher.vbs');
  return `wscript.exe //B "${vbsPath}"`;
}

function isStartupRegistered(options = {}) {
  const platform = options.platform || process.platform;
  if (platform !== 'win32') return false;
  const regRunner = options.regRunner || defaultRegRunner;
  try {
    const out = regRunner(['query', RUN_REG_KEY, '/v', RUN_REG_VALUE]);
    return typeof out === 'string' && out.includes(RUN_REG_VALUE);
  } catch {
    return false;
  }
}

function registerStartup(projectRoot, options = {}) {
  const platform = options.platform || process.platform;
  if (platform !== 'win32') return false;
  const regRunner = options.regRunner || defaultRegRunner;
  const cmd = buildStartupCommand(projectRoot);
  regRunner(['add', RUN_REG_KEY, '/v', RUN_REG_VALUE, '/t', 'REG_SZ', '/d', cmd, '/f']);
  return true;
}

function unregisterStartup(options = {}) {
  const platform = options.platform || process.platform;
  if (platform !== 'win32') return false;
  const regRunner = options.regRunner || defaultRegRunner;
  try {
    regRunner(['delete', RUN_REG_KEY, '/v', RUN_REG_VALUE, '/f']);
  } catch {
    // Ignore if entry does not exist
  }
  return true;
}

function stopWatcher(options = {}) {
  const stateDir = options.stateDir || resolveDefaultStateDir();
  const killFn = options.killFn || ((pid) => process.kill(pid));
  const aliveCheck = options.aliveCheck || isPidAlive;

  const pidFile = getWatcherPidFile(stateDir);
  const pid = readLivePid(pidFile, aliveCheck);
  let stopped = false;
  if (pid) {
    try {
      killFn(pid);
      stopped = true;
    } catch {
      // ignore if already exited
    }
  }
  removePidFile(pidFile);
  return { stopped, pid };
}

function startWatcher(options = {}) {
  const projectRoot = options.projectRoot || path.resolve(__dirname, '..');
  const stateDir = options.stateDir || resolveDefaultStateDir();
  const spawnFn = options.spawnFn || spawn;
  const aliveCheck = options.aliveCheck || isPidAlive;
  const killFn = options.killFn || ((pid) => process.kill(pid));

  const pidFile = getWatcherPidFile(stateDir);
  const existing = readWatcherInfo(pidFile, aliveCheck);
  if (existing) {
    if (existing.version >= WATCHER_VERSION) {
      return { started: false, pid: existing.pid };
    }
    try {
      killFn(existing.pid);
    } catch {
      // ignore if already exited
    }
    removePidFile(pidFile);
  }

  const watcherScript = path.join(projectRoot, 'scripts', 'agy-pet-watcher.cjs');
  const execBin = options.execBin || resolveElectronBinary(projectRoot);
  const childEnv = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };

  const child = spawnFn(
    execBin,
    [watcherScript, '--state-dir', stateDir, '--project-root', projectRoot],
    {
      cwd: projectRoot,
      env: childEnv,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }
  );

  if (child && typeof child.unref === 'function') {
    child.unref();
  }
  if (child && Number.isInteger(child.pid) && child.pid > 0) {
    writeWatcherInfo(pidFile, child.pid, WATCHER_VERSION);
    return { started: true, pid: child.pid };
  }
  return { started: false, pid: null };
}

function getLifecycleState(options = {}) {
  const projectRoot = options.projectRoot || path.resolve(__dirname, '..');
  const stateDir = options.stateDir || resolveDefaultStateDir();
  const platform = options.platform || process.platform;
  const aliveCheck = options.aliveCheck || isPidAlive;

  const cfg = readLifecycleConfig(stateDir);
  const watcherPid = readLivePid(getWatcherPidFile(stateDir), aliveCheck);
  const startupRegistered = isStartupRegistered({
    platform,
    regRunner: options.regRunner,
  });

  return {
    enabled: cfg.followAgyLifecycle,
    watcherRunning: Boolean(watcherPid),
    watcherPid,
    startupRegistered,
    platformSupported: platform === 'win32',
    projectRoot,
    stateDir,
  };
}

function setLifecycleEnabled(enabled, options = {}) {
  const nextEnabled = Boolean(enabled);
  const projectRoot = options.projectRoot || path.resolve(__dirname, '..');
  const stateDir = options.stateDir || resolveDefaultStateDir();
  const platform = options.platform || process.platform;

  writeLifecycleConfig(stateDir, nextEnabled);

  if (nextEnabled) {
    if (platform === 'win32') {
      registerStartup(projectRoot, { platform, regRunner: options.regRunner });
    }
    if (options.manageWatcher !== false) {
      startWatcher({
        projectRoot,
        stateDir,
        spawnFn: options.spawnFn,
        aliveCheck: options.aliveCheck,
        killFn: options.killFn,
        execBin: options.execBin,
      });
    }
  } else {
    if (platform === 'win32') {
      unregisterStartup({ platform, regRunner: options.regRunner });
    }
    if (options.manageWatcher !== false) {
      stopWatcher({
        stateDir,
        killFn: options.killFn,
        aliveCheck: options.aliveCheck,
      });
    }
  }

  return getLifecycleState({
    projectRoot,
    stateDir,
    platform,
    regRunner: options.regRunner,
    aliveCheck: options.aliveCheck,
  });
}

function parseCliArgs(argv) {
  const out = { action: 'status', projectRoot: path.resolve(__dirname, '..'), stateDir: resolveDefaultStateDir() };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--enable') out.action = 'enable';
    else if (arg === '--disable') out.action = 'disable';
    else if (arg === '--status') out.action = 'status';
    else if (arg === '--project-root' && argv[i + 1]) out.projectRoot = argv[++i];
    else if (arg === '--state-dir' && argv[i + 1]) out.stateDir = argv[++i];
  }
  return out;
}

if (require.main === module) {
  const cli = parseCliArgs(process.argv.slice(2));
  let state;
  if (cli.action === 'enable') {
    state = setLifecycleEnabled(true, { projectRoot: cli.projectRoot, stateDir: cli.stateDir });
  } else if (cli.action === 'disable') {
    state = setLifecycleEnabled(false, { projectRoot: cli.projectRoot, stateDir: cli.stateDir });
  } else {
    state = getLifecycleState({ projectRoot: cli.projectRoot, stateDir: cli.stateDir });
  }

  console.log(
    [
      `[星辰哈基米 · Antigravity 联动启停]`,
      `当前开关: ${state.enabled ? '已启用 (跟随 Antigravity 自动启停)' : '未启用'}`,
      `后台守护进程: ${state.watcherRunning ? `运行中 (PID ${state.watcherPid})` : '未运行'}`,
      `开机自启守护: ${state.startupRegistered ? '已注册 (HKCU Run)' : '未注册'}`,
    ].join('\n')
  );
}

module.exports = {
  RUN_REG_KEY,
  RUN_REG_VALUE,
  WATCHER_VERSION,
  buildStartupCommand,
  detectAntigravityAppPids,
  getLifecycleFile,
  getLifecycleState,
  getPetPidFile,
  getWatcherPidFile,
  isPidAlive,
  isStartupRegistered,
  parseTasklistVisiblePids,
  readLifecycleConfig,
  readLivePid,
  readWatcherInfo,
  registerStartup,
  removePidFile,
  resolveDefaultStateDir,
  resolveElectronBinary,
  setLifecycleEnabled,
  startWatcher,
  stopWatcher,
  unregisterStartup,
  writeLifecycleConfig,
  writePidFile,
  writeWatcherInfo,
};
