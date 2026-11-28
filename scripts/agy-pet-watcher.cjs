const { spawn } = require('node:child_process');
const path = require('node:path');
const {
  WATCHER_VERSION,
  detectAntigravityAppPids,
  getPetPidFile,
  getWatcherPidFile,
  readLifecycleConfig,
  readLivePid,
  readWatcherInfo,
  removePidFile,
  resolveDefaultStateDir,
  resolveElectronBinary,
  writeWatcherInfo,
} = require('../electron/lifecycleManager.cjs');

const POLL_INTERVAL_MS = 2500;
const OFFLINE_GRACE_TICKS = 3;

function evaluateWatcherTick(state, input) {
  const graceTicks = input.graceTicks || OFFLINE_GRACE_TICKS;
  if (!input.enabled) {
    return { action: 'exit', nextState: state };
  }

  const pids = Array.isArray(input.activeAgyPids) ? input.activeAgyPids : [];
  if (pids.length > 0) {
    const sig = [...pids].sort((a, b) => a - b).join(',');
    if (sig !== state.lastLaunchedSig) {
      return {
        action: input.petPid ? 'idle' : 'launch-pet',
        nextState: {
          lastLaunchedSig: sig,
          seenAgyActive: true,
          offlineTicks: 0,
        },
      };
    }
    return {
      action: 'idle',
      nextState: {
        ...state,
        seenAgyActive: true,
        offlineTicks: 0,
      },
    };
  }

  if (!state.seenAgyActive) {
    return {
      action: 'idle',
      nextState: {
        ...state,
        offlineTicks: 0,
      },
    };
  }

  const nextOffline = (state.offlineTicks || 0) + 1;
  if (nextOffline < graceTicks) {
    return {
      action: 'idle',
      nextState: {
        ...state,
        offlineTicks: nextOffline,
      },
    };
  }

  return {
    action: input.petPid ? 'stop-pet' : 'idle',
    nextState: {
      lastLaunchedSig: '',
      seenAgyActive: false,
      offlineTicks: 0,
    },
  };
}

function parseWatcherArgs(argv) {
  const out = {
    projectRoot: path.resolve(__dirname, '..'),
    stateDir: resolveDefaultStateDir(),
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--project-root' && argv[i + 1]) out.projectRoot = argv[++i];
    else if (argv[i] === '--state-dir' && argv[i + 1]) out.stateDir = argv[++i];
  }
  return out;
}

function launchPetProcess(projectRoot) {
  const execBin = resolveElectronBinary(projectRoot);
  const childEnv = { ...process.env };
  delete childEnv.ELECTRON_RUN_AS_NODE;

  const child = spawn(execBin, ['.', '--launched-by-watcher'], {
    cwd: projectRoot,
    env: childEnv,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  if (typeof child.unref === 'function') {
    child.unref();
  }
}

function startWatcherLoop() {
  const { projectRoot, stateDir } = parseWatcherArgs(process.argv.slice(2));
  const watcherPidFile = getWatcherPidFile(stateDir);
  const petPidFile = getPetPidFile(stateDir);

  const existing = readWatcherInfo(watcherPidFile);
  if (existing && existing.pid !== process.pid && existing.version >= WATCHER_VERSION) {
    process.exit(0);
  }
  if (existing && existing.pid !== process.pid && existing.version < WATCHER_VERSION) {
    try {
      process.kill(existing.pid);
    } catch {
      // ignore if already exited
    }
  }

  writeWatcherInfo(watcherPidFile, process.pid, WATCHER_VERSION);

  let state = {
    lastLaunchedSig: '',
    seenAgyActive: false,
    offlineTicks: 0,
  };

  let timer = null;
  let inFlight = false;

  const cleanupAndExit = (code = 0) => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    removePidFile(watcherPidFile, process.pid);
    process.exit(code);
  };

  process.on('SIGINT', () => cleanupAndExit(0));
  process.on('SIGTERM', () => cleanupAndExit(0));
  process.on('exit', () => {
    removePidFile(watcherPidFile, process.pid);
  });

  const tick = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const cfg = readLifecycleConfig(stateDir);
      const activeAgyPids = cfg.followAgyLifecycle ? await detectAntigravityAppPids() : [];
      const petPid = readLivePid(petPidFile);

      const decision = evaluateWatcherTick(state, {
        enabled: cfg.followAgyLifecycle,
        activeAgyPids,
        petPid,
        graceTicks: OFFLINE_GRACE_TICKS,
      });
      state = decision.nextState;

      if (decision.action === 'exit') {
        cleanupAndExit(0);
        return;
      }
      if (decision.action === 'launch-pet') {
        try {
          launchPetProcess(projectRoot);
        } catch {
          // ignore transient launch errors
        }
      } else if (decision.action === 'stop-pet' && petPid) {
        try {
          process.kill(petPid);
        } catch {
          // pet already closed cleanly
        }
      }
    } finally {
      inFlight = false;
    }
  };

  void tick();
  timer = setInterval(() => {
    void tick();
  }, POLL_INTERVAL_MS);
}

if (require.main === module) {
  startWatcherLoop();
}

module.exports = {
  OFFLINE_GRACE_TICKS,
  POLL_INTERVAL_MS,
  evaluateWatcherTick,
};
