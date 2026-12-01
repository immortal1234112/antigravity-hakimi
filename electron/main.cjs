const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  ipcMain,
  nativeImage,
  screen,
} = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createAgyMonitor, createOfflineSnapshot } = require('./agyMonitor.cjs');
const {
  detectAntigravityAppPids,
  getLifecycleState,
  getPetPidFile,
  removePidFile,
  setLifecycleEnabled,
  startWatcher,
  writePidFile,
} = require('./lifecycleManager.cjs');

const isDev = process.argv.includes('--dev');
const PET_SIZE_MIN = 110;
const PET_SIZE_MAX = 240;
const PET_SIZE_DEFAULT = 172;
const EDGE_SNAP_OUTER = 34;
const EDGE_SNAP_INNER = 14;
const PREFERRED_PORT = 17325;
const GAME_ASPECT_RATIO = 16 / 10;

function clampPetSize(size) {
  if (typeof size !== 'number' || !Number.isFinite(size)) return PET_SIZE_DEFAULT;
  return Math.max(PET_SIZE_MIN, Math.min(PET_SIZE_MAX, Math.round(size)));
}

let currentPetSize = PET_SIZE_DEFAULT;

function getPetMetrics(size = currentPetSize) {
  const visualSize = clampPetSize(size);
  const winW = Math.max(320, visualSize + 100);
  const winH = Math.max(380, visualSize + 208);
  const dockW = Math.round(visualSize * (288 / 512));
  const marginX = Math.round((winW - visualSize) / 2);
  const undockShiftX = Math.round(winW / 2 - dockW / 2);
  const dragOverhangX = undockShiftX + 4;
  return { visualSize, winW, winH, dockW, marginX, undockShiftX, dragOverhangX };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

let petWin = null;
let panelWin = null;
let alarmWin = null;
let gameWin = null;
let isGameMaximized = false;
let gamePreMaxBounds = null;
let tray = null;
let staticServer = null;
let staticPort = null;
let isAlwaysOnTop = true;
let dragOrigin = null;
let currentDockEdge = 'none';
let lastDragEdgeHint = 'none';
let agyMonitor = null;
let latestQuotaAlert = null;
let pendingPanelPreset = null;
let followAgyLifecycle = false;
let lifecycleTimer = null;
let seenAgyAliveInSession = false;
let agyOfflineTicks = 0;
let rebuildTrayMenu = null;

const PROJECT_ROOT = path.resolve(__dirname, '..');

function syncAutoCloseTimer(enabled) {
  if (lifecycleTimer) {
    clearInterval(lifecycleTimer);
    lifecycleTimer = null;
  }
  seenAgyAliveInSession = Boolean(enabled) && process.argv.includes('--launched-by-watcher');
  agyOfflineTicks = 0;
  if (!enabled) return;

  let checkInFlight = false;
  const checkTick = async () => {
    if (checkInFlight) return;
    checkInFlight = true;
    try {
      const pids = await detectAntigravityAppPids();
      if (pids.length > 0) {
        seenAgyAliveInSession = true;
        agyOfflineTicks = 0;
        return;
      }
      if (!seenAgyAliveInSession) return;
      agyOfflineTicks += 1;
      if (agyOfflineTicks >= 2) {
        if (lifecycleTimer) {
          clearInterval(lifecycleTimer);
          lifecycleTimer = null;
        }
        app.quit();
      }
    } finally {
      checkInFlight = false;
    }
  };

  void checkTick();
  lifecycleTimer = setInterval(() => {
    void checkTick();
  }, 2500);
  if (typeof lifecycleTimer.unref === 'function') {
    lifecycleTimer.unref();
  }
}

function applyLifecycleToggle(enabled) {
  const nextState = setLifecycleEnabled(Boolean(enabled), {
    projectRoot: PROJECT_ROOT,
    stateDir: app.getPath('userData'),
  });
  followAgyLifecycle = nextState.enabled;
  syncAutoCloseTimer(followAgyLifecycle);
  if (rebuildTrayMenu) rebuildTrayMenu();
  broadcastAll('agy-lifecycle-update', nextState, -1);
  return nextState;
}

function resolveSafeStaticFile(rootDir, subPath) {
  const filePath = path.resolve(rootDir, `.${subPath}`);
  const rel = path.relative(rootDir, filePath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return filePath;
}

function startStaticServer() {
  if (isDev) return Promise.resolve(5173);
  if (staticServer && staticPort) return Promise.resolve(staticPort);

  const distRoot = path.resolve(__dirname, '..', 'dist');
  const minigameDistRoot = path.resolve(distRoot, 'minigame');
  const minigameSourceDistRoot = path.resolve(__dirname, '..', '小游戏', 'dist');

  const createServerInstance = () =>
    http.createServer((req, res) => {
      try {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        let relPath = decodeURIComponent(parsed.pathname);
        if (relPath === '/') relPath = '/index.html';

        let filePath = null;
        if (relPath === '/minigame') {
          res.writeHead(302, { Location: '/minigame/' });
          res.end();
          return;
        }
        if (relPath.startsWith('/minigame/')) {
          const subPath =
            relPath === '/minigame/' ? '/index.html' : relPath.slice('/minigame'.length);
          const primary = resolveSafeStaticFile(minigameDistRoot, subPath);
          const fallback = resolveSafeStaticFile(minigameSourceDistRoot, subPath);
          if (!primary && !fallback) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
          }
          filePath =
            primary && fs.existsSync(primary)
              ? primary
              : fallback && fs.existsSync(fallback)
                ? fallback
                : primary || fallback;
        } else {
          filePath = resolveSafeStaticFile(distRoot, relPath);
          if (!filePath) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
          }
        }

        fs.readFile(filePath, (err, data) => {
          if (err) {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          const ext = path.extname(filePath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache',
          });
          res.end(data);
        });
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
      }
    });

  return new Promise((resolve, reject) => {
    const server = createServerInstance();
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        const fallback = createServerInstance();
        fallback.once('error', reject);
        fallback.listen(0, '127.0.0.1', () => {
          const addr = fallback.address();
          staticServer = fallback;
          staticPort = typeof addr === 'object' && addr ? addr.port : 17325;
          resolve(staticPort);
        });
      } else {
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      const addr = server.address();
      staticServer = server;
      staticPort = typeof addr === 'object' && addr ? addr.port : PREFERRED_PORT;
      resolve(staticPort);
    });
  });
}

function getPosFile() {
  return path.join(app.getPath('userData'), 'pet-position.json');
}

function getDefaultPetPosition() {
  const { winW, winH } = getPetMetrics();
  const workArea = screen.getPrimaryDisplay().workArea;
  return {
    x: workArea.x + workArea.width - winW - 16,
    y: workArea.y + workArea.height - winH - 4,
    dockEdge: 'none',
    petSize: currentPetSize,
  };
}

function getDisplayNeighbors(display) {
  const db = display.bounds;
  let hasLeftNeighbor = false;
  let hasRightNeighbor = false;
  for (const other of screen.getAllDisplays()) {
    if (other.id === display.id) continue;
    const ob = other.bounds;
    const verticalOverlap = Math.min(db.y + db.height, ob.y + ob.height) - Math.max(db.y, ob.y);
    if (verticalOverlap <= 0) continue;
    if (Math.abs(ob.x + ob.width - db.x) <= 12) hasLeftNeighbor = true;
    if (Math.abs(ob.x - (db.x + db.width)) <= 12) hasRightNeighbor = true;
  }
  return { hasLeftNeighbor, hasRightNeighbor };
}

function resolveTargetDisplay(x, y, cursorPoint = null) {
  if (cursorPoint && typeof cursorPoint.x === 'number' && typeof cursorPoint.y === 'number') {
    return screen.getDisplayNearestPoint({
      x: Math.round(cursorPoint.x),
      y: Math.round(cursorPoint.y),
    });
  }
  const { winW, winH } = getPetMetrics();
  const displays = screen.getAllDisplays();
  return (
    displays.find((d) => {
      const b = d.workArea;
      return (
        x + winW / 2 >= b.x &&
        x + winW / 2 <= b.x + b.width &&
        y + winH / 2 >= b.y &&
        y + winH / 2 <= b.y + b.height
      );
    }) || screen.getPrimaryDisplay()
  );
}

function clampPosition(x, y, options = {}) {
  const { allowOverhang = false, cursorPoint = null } = options;
  const { winW, winH, dragOverhangX } = getPetMetrics();
  const targetDisplay = resolveTargetDisplay(x, y, cursorPoint);
  const b = targetDisplay.workArea;
  const { hasLeftNeighbor, hasRightNeighbor } = getDisplayNeighbors(targetDisplay);

  const minX = allowOverhang
    ? hasLeftNeighbor
      ? -Infinity
      : b.x - dragOverhangX
    : b.x;
  const maxX = allowOverhang
    ? hasRightNeighbor
      ? Infinity
      : b.x + b.width - winW + dragOverhangX
    : Math.max(b.x, b.x + b.width - winW);
  const minY = b.y;
  const maxY = Math.max(b.y, b.y + b.height - winH);

  return {
    x: Math.max(minX, Math.min(maxX, Math.round(x))),
    y: Math.max(minY, Math.min(maxY, Math.round(y))),
    display: targetDisplay,
  };
}

function detectDockEdge(winX, winY, cursorPoint = null) {
  const { winW, marginX, dragOverhangX } = getPetMetrics();
  const targetDisplay = resolveTargetDisplay(winX, winY, cursorPoint);
  const b = targetDisplay.workArea;
  const { hasLeftNeighbor, hasRightNeighbor } = getDisplayNeighbors(targetDisplay);
  const petLeft = winX + marginX;
  const petRight = winX + winW - marginX;
  const leftThresh = hasLeftNeighbor ? EDGE_SNAP_INNER : EDGE_SNAP_OUTER;
  const rightThresh = hasRightNeighbor ? EDGE_SNAP_INNER : EDGE_SNAP_OUTER;

  if (petLeft <= b.x + leftThresh && petLeft >= b.x - dragOverhangX - 24) {
    return { edge: 'left', display: targetDisplay };
  }
  if (petRight >= b.x + b.width - rightThresh && petRight <= b.x + b.width + dragOverhangX + 24) {
    return { edge: 'right', display: targetDisplay };
  }
  return { edge: 'none', display: targetDisplay };
}

function setDockEdge(edge, notify = true) {
  const normalized = edge === 'left' || edge === 'right' ? edge : 'none';
  currentDockEdge = normalized;
  if (notify && petWin && !petWin.isDestroyed()) {
    petWin.webContents.send('pet:sync', { event: 'set-dock-edge', payload: normalized });
  }
}

function loadSavedPosition() {
  try {
    const raw = fs.readFileSync(getPosFile(), 'utf8');
    const parsed = JSON.parse(raw);
    if (typeof parsed.petSize === 'number') {
      currentPetSize = clampPetSize(parsed.petSize);
    }
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      const { winW } = getPetMetrics();
      const dockEdge = parsed.dockEdge === 'left' || parsed.dockEdge === 'right' ? parsed.dockEdge : 'none';
      const clamped = clampPosition(parsed.x, parsed.y);
      const b = clamped.display.workArea;
      const snappedX =
        dockEdge === 'left'
          ? b.x
          : dockEdge === 'right'
          ? Math.max(b.x, b.x + b.width - winW)
          : clamped.x;
      return { x: snappedX, y: clamped.y, dockEdge, petSize: currentPetSize };
    }
  } catch {
    // fallback to default bottom-right
  }
  return getDefaultPetPosition();
}

function savePosition(x, y, dockEdge = currentDockEdge, petSize = currentPetSize) {
  try {
    fs.writeFileSync(
      getPosFile(),
      JSON.stringify({ x: Math.round(x), y: Math.round(y), dockEdge, petSize })
    );
  } catch {
    // ignore write errors
  }
}

function getAppUrl(query) {
  const qs = new URLSearchParams(query).toString();
  const port = isDev ? 5173 : staticPort || PREFERRED_PORT;
  return `http://127.0.0.1:${port}/?${qs}`;
}

function attachWindowDiagnostics(win, label) {
  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[${label}] did-fail-load (${errorCode}): ${errorDescription} -> ${validatedURL}`);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[${label}] render-process-gone:`, details);
  });
}

function broadcastAll(event, payload, senderWebContentsId) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && win.webContents.id !== senderWebContentsId) {
      win.webContents.send('pet:sync', { event, payload });
    }
  }
}

function setPetBoundsSafe(x, y, persist = false, options = {}) {
  if (!petWin || petWin.isDestroyed()) return null;
  const { winW, winH } = getPetMetrics();
  const clamped = clampPosition(x, y, options);
  petWin.setBounds({
    x: clamped.x,
    y: clamped.y,
    width: winW,
    height: winH,
  });
  if (persist) {
    savePosition(clamped.x, clamped.y, currentDockEdge, currentPetSize);
  }
  return clamped;
}

function dockPetToEdge(edge) {
  if (!petWin || petWin.isDestroyed()) return;
  const { winW, winH } = getPetMetrics();
  const normalized = edge === 'left' || edge === 'right' ? edge : 'none';
  const bounds = petWin.getBounds();
  const display = resolveTargetDisplay(bounds.x, bounds.y);
  const b = display.workArea;
  const clampedY = Math.max(b.y, Math.min(Math.max(b.y, b.y + b.height - winH), bounds.y));

  let nextX = bounds.x;
  if (normalized === 'left') {
    nextX = b.x;
  } else if (normalized === 'right') {
    nextX = Math.max(b.x, b.x + b.width - winW);
  } else {
    nextX = clampPosition(bounds.x, clampedY).x;
  }

  petWin.setBounds({
    x: Math.round(nextX),
    y: Math.round(clampedY),
    width: winW,
    height: winH,
  });
  setDockEdge(normalized, true);
  savePosition(nextX, clampedY, normalized, currentPetSize);
}

function updatePetSize(nextSize) {
  const clampedSize = clampPetSize(nextSize);
  if (clampedSize === currentPetSize) return;
  const oldM = getPetMetrics(currentPetSize);
  const newM = getPetMetrics(clampedSize);
  currentPetSize = clampedSize;

  if (!petWin || petWin.isDestroyed()) return;
  const oldBounds = petWin.getBounds();
  const display = resolveTargetDisplay(oldBounds.x, oldBounds.y);
  const b = display.workArea;

  const rawY = oldBounds.y + (oldM.winH - newM.winH);
  const clampedY = Math.max(b.y, Math.min(Math.max(b.y, b.y + b.height - newM.winH), rawY));

  let rawX = oldBounds.x + Math.round((oldM.winW - newM.winW) / 2);
  if (currentDockEdge === 'left') {
    rawX = b.x;
  } else if (currentDockEdge === 'right') {
    rawX = Math.max(b.x, b.x + b.width - newM.winW);
  } else {
    rawX = Math.max(b.x, Math.min(Math.max(b.x, b.x + b.width - newM.winW), rawX));
  }

  petWin.setMinimumSize(newM.winW, newM.winH);
  petWin.setMaximumSize(newM.winW, newM.winH);
  petWin.setBounds({
    x: Math.round(rawX),
    y: Math.round(clampedY),
    width: newM.winW,
    height: newM.winH,
  });
  savePosition(rawX, clampedY, currentDockEdge, currentPetSize);
}

function createPetWindow() {
  const pos = loadSavedPosition();
  const { winW, winH } = getPetMetrics();
  currentDockEdge = pos.dockEdge || 'none';
  const url = getAppUrl({ mode: 'desktop-pet' });

  petWin = new BrowserWindow({
    width: winW,
    height: winH,
    minWidth: winW,
    maxWidth: winW,
    minHeight: winH,
    maxHeight: winH,
    x: pos.x,
    y: pos.y,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    alwaysOnTop: isAlwaysOnTop,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  attachWindowDiagnostics(petWin, 'petWin');

  petWin.once('ready-to-show', () => {
    if (!petWin || petWin.isDestroyed()) return;
    petWin.show();
    petWin.setAlwaysOnTop(isAlwaysOnTop, isAlwaysOnTop ? 'screen-saver' : 'normal');
  });

  petWin.webContents.on('did-finish-load', () => {
    if (!petWin || petWin.isDestroyed()) return;
    if (!petWin.isVisible()) petWin.show();
    petWin.webContents.send('pet:sync', { event: 'set-dock-edge', payload: currentDockEdge });
  });

  petWin.setAlwaysOnTop(isAlwaysOnTop, 'screen-saver');
  petWin.setIgnoreMouseEvents(true, { forward: true });
  petWin.loadURL(url);

  petWin.on('closed', () => {
    petWin = null;
  });
}

function openPanelWindow(arg = 'settings') {
  const rawTab = typeof arg === 'string' ? arg : arg && arg.tab ? arg.tab : 'settings';
  const tab = rawTab === 'workshop' || rawTab === 'radar' ? rawTab : 'settings';
  const preset = typeof arg === 'object' && arg ? arg.preset || null : null;

  if (panelWin && !panelWin.isDestroyed()) {
    panelWin.show();
    panelWin.focus();
    panelWin.webContents.send('pet:sync', { event: 'switch-panel-tab', payload: tab });
    if (preset) {
      panelWin.webContents.send('pet:sync', { event: 'apply-workshop-preset', payload: preset });
    }
    return;
  }

  pendingPanelPreset = preset;
  const workArea = screen.getPrimaryDisplay().workArea;
  const panelW = Math.min(650, Math.max(540, workArea.width - 60));
  const panelH = Math.min(600, Math.max(480, workArea.height - 60));

  panelWin = new BrowserWindow({
    width: panelW,
    height: panelH,
    show: false,
    transparent: true,
    frame: false,
    resizable: true,
    minWidth: 520,
    minHeight: 460,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  attachWindowDiagnostics(panelWin, 'panelWin');
  panelWin.once('ready-to-show', () => {
    if (panelWin && !panelWin.isDestroyed()) panelWin.show();
  });

  panelWin.webContents.on('did-finish-load', () => {
    if (panelWin && !panelWin.isDestroyed() && pendingPanelPreset) {
      panelWin.webContents.send('pet:sync', {
        event: 'apply-workshop-preset',
        payload: pendingPanelPreset,
      });
      pendingPanelPreset = null;
    }
  });

  panelWin.center();
  panelWin.loadURL(getAppUrl({ mode: 'desktop-panel', tab }));
  panelWin.on('closed', () => {
    panelWin = null;
    pendingPanelPreset = null;
  });
}

function openAlarmWindow(arg) {
  const style = typeof arg === 'string' ? arg : arg && arg.style ? arg.style : undefined;
  const quotaAlert = typeof arg === 'object' && arg ? arg.quotaAlert || null : null;
  if (style === 'quota-exhausted') {
    latestQuotaAlert = quotaAlert;
  }

  if (petWin && !petWin.isDestroyed()) {
    petWin.webContents.send('pet:sync', { event: 'set-action', payload: 'ban' });
  }

  if (alarmWin && !alarmWin.isDestroyed()) {
    alarmWin.show();
    alarmWin.focus();
    if (style) {
      alarmWin.webContents.send('pet:sync', { event: 'set-alarm-style', payload: style });
    }
    alarmWin.webContents.send('pet:sync', {
      event: 'set-alarm-state',
      payload: { style, quotaAlert },
    });
    return;
  }

  const workArea = screen.getPrimaryDisplay().workArea;
  const alarmW = Math.min(540, Math.max(460, workArea.width - 60));
  const alarmH = Math.min(460, Math.max(400, workArea.height - 60));

  alarmWin = new BrowserWindow({
    width: alarmW,
    height: alarmH,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  attachWindowDiagnostics(alarmWin, 'alarmWin');
  alarmWin.once('ready-to-show', () => {
    if (alarmWin && !alarmWin.isDestroyed()) alarmWin.show();
  });

  alarmWin.webContents.on('did-finish-load', () => {
    if (alarmWin && !alarmWin.isDestroyed()) {
      alarmWin.webContents.send('pet:sync', {
        event: 'set-alarm-state',
        payload: { style, quotaAlert },
      });
    }
  });

  alarmWin.setAlwaysOnTop(true, 'screen-saver');
  alarmWin.center();
  const query = style ? { mode: 'desktop-alarm', style } : { mode: 'desktop-alarm' };
  alarmWin.loadURL(getAppUrl(query));
  alarmWin.on('closed', () => {
    alarmWin = null;
  });
}

function computeGameWindowBounds() {
  const display =
    petWin && !petWin.isDestroyed()
      ? screen.getDisplayMatching(petWin.getBounds())
      : screen.getPrimaryDisplay();
  const workArea = display.workArea;
  const maxW = Math.max(720, Math.floor(workArea.width * 0.88));
  const maxH = Math.max(480, Math.floor(workArea.height * 0.90));
  let width = Math.min(1280, maxW);
  let height = Math.round(width / GAME_ASPECT_RATIO);
  if (height > maxH) {
    height = maxH;
    width = Math.round(height * GAME_ASPECT_RATIO);
  }
  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y = Math.round(workArea.y + (workArea.height - height) / 2);
  return {
    x,
    y,
    width,
    height,
    minWidth: Math.min(960, width),
    minHeight: Math.min(600, height),
  };
}

function toggleGameWindowMaximize() {
  if (!gameWin || gameWin.isDestroyed()) return false;
  if (!isGameMaximized) {
    const currentBounds = gameWin.getBounds();
    gamePreMaxBounds = currentBounds;
    const display = screen.getDisplayMatching(currentBounds);
    const workArea = display.workArea;
    gameWin.setAspectRatio(0);
    gameWin.setBounds({
      x: workArea.x,
      y: workArea.y,
      width: workArea.width,
      height: workArea.height,
    });
    isGameMaximized = true;
  } else {
    const restoreBounds = gamePreMaxBounds || computeGameWindowBounds();
    gameWin.setBounds({
      x: restoreBounds.x,
      y: restoreBounds.y,
      width: restoreBounds.width,
      height: restoreBounds.height,
    });
    gameWin.setAspectRatio(GAME_ASPECT_RATIO);
    isGameMaximized = false;
  }
  gameWin.webContents.send('pet:sync', {
    event: 'game-maximize-state',
    payload: isGameMaximized,
  });
  return isGameMaximized;
}

function openGameWindow() {
  if (gameWin && !gameWin.isDestroyed()) {
    if (gameWin.isMinimized()) gameWin.restore();
    gameWin.show();
    gameWin.focus();
    return;
  }

  const bounds = computeGameWindowBounds();
  isGameMaximized = false;
  gamePreMaxBounds = null;

  gameWin = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: bounds.minWidth,
    minHeight: bounds.minHeight,
    show: false,
    transparent: true,
    frame: false,
    resizable: true,
    maximizable: false,
    alwaysOnTop: false,
    backgroundColor: '#00000000',
    icon: resolveTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  gameWin.setAspectRatio(GAME_ASPECT_RATIO);
  attachWindowDiagnostics(gameWin, 'gameWin');

  gameWin.once('ready-to-show', () => {
    if (gameWin && !gameWin.isDestroyed()) gameWin.show();
  });

  gameWin.loadURL(getAppUrl({ mode: 'desktop-game' }));
  gameWin.on('closed', () => {
    gameWin = null;
    isGameMaximized = false;
    gamePreMaxBounds = null;
  });
}

function resolveTrayIcon() {
  const distIcon = path.join(__dirname, '..', 'dist', 'sprites', 'idle.png');
  const publicIcon = path.join(__dirname, '..', 'public', 'sprites', 'idle.png');
  const iconPath = fs.existsSync(distIcon) ? distIcon : publicIcon;
  return nativeImage.createFromBuffer(fs.readFileSync(iconPath)).resize({ width: 32, height: 32 });
}

function updateTrayTooltip(snapshot) {
  if (!tray) return;
  try {
    if (snapshot && snapshot.status === 'connected' && typeof snapshot.lowestRemainingPercent === 'number') {
      const poolText = snapshot.primaryPoolName ? `${snapshot.primaryPoolName} ` : '';
      tray.setToolTip(`星辰哈基米 · AGY ${poolText}${snapshot.lowestRemainingPercent}%`);
    } else {
      tray.setToolTip('星辰哈基米 · 赛博监工小挂件（AGY 待机中）');
    }
  } catch {
    // ignore tray tooltip errors
  }
}

function createTray() {
  try {
    tray = new Tray(resolveTrayIcon());
    tray.setToolTip('星辰哈基米 · 赛博监工小挂件');
  } catch (err) {
    console.error('[tray] Failed to create tray icon:', err);
    return;
  }

  const sendToPet = (event, payload) => {
    if (petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:sync', { event, payload });
    }
  };

  tray.on('click', () => {
    if (!petWin || petWin.isDestroyed()) {
      createPetWindow();
      return;
    }
    petWin.show();
    petWin.moveTop();
    sendToPet('trigger-quote');
  });

  const buildMenu = () =>
    Menu.buildFromTemplate([
      {
        label: '切换动作',
        submenu: [
          { label: '✨ 待机', click: () => sendToPet('set-action', 'idle') },
          { label: '⚡ 卖萌', click: () => sendToPet('set-action', 'wink') },
          { label: '💻 敲代码', click: () => sendToPet('set-action', 'coding') },
          { label: '😳 戳一戳', click: () => sendToPet('set-action', 'poke') },
          { label: '⛔ 禁加班', click: () => sendToPet('set-action', 'ban') },
          { label: '🌙 打盹', click: () => sendToPet('set-action', 'sleep') },
        ],
      },
      {
        label: '💬 冒一句骚话',
        click: () => {
          if (petWin && !petWin.isDestroyed()) {
            petWin.show();
            sendToPet('trigger-quote');
          }
        },
      },
      {
        label: '📡 用量雷达',
        click: () => openPanelWindow('radar'),
      },
      {
        label: '🎛️ 控制台',
        click: () => openPanelWindow('settings'),
      },
      {
        label: '🔥 赛博炼蛊',
        click: () => openGameWindow(),
      },
      { type: 'separator' },
      {
        label: '📌 始终置顶',
        type: 'checkbox',
        checked: isAlwaysOnTop,
        click: (item) => {
          isAlwaysOnTop = item.checked;
          if (petWin && !petWin.isDestroyed()) {
            petWin.setAlwaysOnTop(isAlwaysOnTop, isAlwaysOnTop ? 'screen-saver' : 'normal');
          }
        },
      },
      {
        label: '🔗 跟随 AGY 自动启停',
        type: 'checkbox',
        checked: followAgyLifecycle,
        click: (item) => {
          applyLifecycleToggle(item.checked);
        },
      },
      {
        label: '◀️ 贴靠屏幕左侧',
        click: () => dockPetToEdge('left'),
      },
      {
        label: '▶️ 贴靠屏幕右侧',
        click: () => dockPetToEdge('right'),
      },
      {
        label: '📍 复位到右下角',
        click: () => {
          if (petWin && !petWin.isDestroyed()) {
            const def = getDefaultPetPosition();
            setDockEdge('none', true);
            setPetBoundsSafe(def.x, def.y, true);
          }
        },
      },
      {
        label: '👁️ 显示 / 隐藏桌宠',
        click: () => {
          if (!petWin || petWin.isDestroyed()) {
            createPetWindow();
          } else if (petWin.isVisible()) {
            petWin.hide();
          } else {
            petWin.show();
            petWin.moveTop();
          }
        },
      },
      { type: 'separator' },
      {
        label: '退出星辰哈基米',
        click: () => app.quit(),
      },
    ]);

  rebuildTrayMenu = () => {
    if (tray) tray.setContextMenu(buildMenu());
  };
  rebuildTrayMenu();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (petWin && !petWin.isDestroyed()) {
      petWin.show();
      petWin.moveTop();
      petWin.webContents.send('pet:sync', { event: 'trigger-quote' });
    }
  });

  app.whenReady().then(async () => {
    await startStaticServer();
    createPetWindow();
    createTray();

    ipcMain.on('pet:set-ignore-mouse', (event, ignore) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) return;
      if (ignore) {
        win.setIgnoreMouseEvents(true, { forward: true });
      } else {
        win.setIgnoreMouseEvents(false);
      }
    });

    ipcMain.handle('pet:get-position', (event) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) return [0, 0];
      return win.getPosition();
    });

    ipcMain.on('pet:set-position', (event, payload) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed() || !payload) return;
      if (win === petWin) {
        setPetBoundsSafe(payload.x, payload.y, Boolean(payload.persist));
      } else {
        const clamped = clampPosition(payload.x, payload.y);
        win.setPosition(clamped.x, clamped.y);
      }
    });

    ipcMain.handle('pet:get-dock-edge', () => currentDockEdge);

    ipcMain.on('pet:dock-edge', (_event, edge) => {
      dockPetToEdge(edge);
    });

    ipcMain.on('pet:set-pet-size', (_event, size) => {
      updatePetSize(size);
    });

    ipcMain.on('pet:drag-start', () => {
      if (!petWin || petWin.isDestroyed()) return;
      const { winW, winH, undockShiftX } = getPetMetrics();
      const bounds = petWin.getBounds();
      const cursor = screen.getCursorScreenPoint();
      let startX = bounds.x;
      if (currentDockEdge === 'left') {
        startX = bounds.x - undockShiftX;
      } else if (currentDockEdge === 'right') {
        startX = bounds.x + undockShiftX;
      }
      if (startX !== bounds.x) {
        petWin.setBounds({
          x: Math.round(startX),
          y: Math.round(bounds.y),
          width: winW,
          height: winH,
        });
      }
      if (currentDockEdge !== 'none') {
        setDockEdge('none', true);
      }
      lastDragEdgeHint = 'none';
      dragOrigin = {
        cursor,
        win: { x: Math.round(startX), y: Math.round(bounds.y), width: winW, height: winH },
      };
    });

    ipcMain.on('pet:drag-move', () => {
      if (!petWin || petWin.isDestroyed()) return;
      if (!dragOrigin) {
        dragOrigin = {
          cursor: screen.getCursorScreenPoint(),
          win: petWin.getBounds(),
        };
        return;
      }
      const cur = screen.getCursorScreenPoint();
      const nextX = dragOrigin.win.x + (cur.x - dragOrigin.cursor.x);
      const nextY = dragOrigin.win.y + (cur.y - dragOrigin.cursor.y);
      const clamped = setPetBoundsSafe(nextX, nextY, false, {
        allowOverhang: true,
        cursorPoint: cur,
      });
      if (clamped) {
        const hint = detectDockEdge(clamped.x, clamped.y, cur).edge;
        if (hint !== lastDragEdgeHint) {
          lastDragEdgeHint = hint;
          petWin.webContents.send('pet:sync', { event: 'set-edge-hint', payload: hint });
        }
      }
    });

    ipcMain.on('pet:drag-end', () => {
      if (!petWin || petWin.isDestroyed()) {
        dragOrigin = null;
        lastDragEdgeHint = 'none';
        return;
      }
      if (lastDragEdgeHint !== 'none') {
        lastDragEdgeHint = 'none';
        petWin.webContents.send('pet:sync', { event: 'set-edge-hint', payload: 'none' });
      }
      const { winW, winH } = getPetMetrics();
      const cur = screen.getCursorScreenPoint();
      const rawX = dragOrigin ? dragOrigin.win.x + (cur.x - dragOrigin.cursor.x) : petWin.getBounds().x;
      const rawY = dragOrigin ? dragOrigin.win.y + (cur.y - dragOrigin.cursor.y) : petWin.getBounds().y;
      const clampedDrag = clampPosition(rawX, rawY, {
        allowOverhang: true,
        cursorPoint: cur,
      });
      const detected = detectDockEdge(clampedDrag.x, clampedDrag.y, cur);
      const b = detected.display.workArea;

      if (detected.edge === 'left') {
        const finalY = Math.max(b.y, Math.min(Math.max(b.y, b.y + b.height - winH), clampedDrag.y));
        petWin.setBounds({ x: b.x, y: Math.round(finalY), width: winW, height: winH });
        setDockEdge('left', true);
        savePosition(b.x, finalY, 'left', currentPetSize);
      } else if (detected.edge === 'right') {
        const finalX = Math.max(b.x, b.x + b.width - winW);
        const finalY = Math.max(b.y, Math.min(Math.max(b.y, b.y + b.height - winH), clampedDrag.y));
        petWin.setBounds({ x: finalX, y: Math.round(finalY), width: winW, height: winH });
        setDockEdge('right', true);
        savePosition(finalX, finalY, 'right', currentPetSize);
      } else {
        const finalClamped = clampPosition(rawX, rawY, {
          allowOverhang: false,
          cursorPoint: cur,
        });
        petWin.setBounds({
          x: finalClamped.x,
          y: finalClamped.y,
          width: winW,
          height: winH,
        });
        setDockEdge('none', true);
        savePosition(finalClamped.x, finalClamped.y, 'none', currentPetSize);
      }
      dragOrigin = null;
    });

    ipcMain.on('pet:open-panel', (_event, arg) => {
      openPanelWindow(arg || 'settings');
    });

    ipcMain.on('pet:open-game', () => {
      openGameWindow();
    });

    ipcMain.on('pet:open-alarm', (_event, arg) => {
      openAlarmWindow(arg);
    });

    ipcMain.handle('pet:get-quota-alert', () => latestQuotaAlert);

    ipcMain.handle('agy:get-usage', () => {
      return agyMonitor ? agyMonitor.getSnapshot() : createOfflineSnapshot();
    });

    ipcMain.handle('agy:refresh-usage', async () => {
      if (!agyMonitor) return createOfflineSnapshot();
      return agyMonitor.refresh();
    });

    ipcMain.on('agy:set-poll-interval', (_event, seconds) => {
      agyMonitor?.setPollIntervalSec(seconds);
    });

    ipcMain.handle('agy:get-lifecycle-state', () => {
      return getLifecycleState({
        projectRoot: PROJECT_ROOT,
        stateDir: app.getPath('userData'),
      });
    });

    ipcMain.handle('agy:set-lifecycle-enabled', (_event, enabled) => {
      return applyLifecycleToggle(Boolean(enabled));
    });

    ipcMain.on('pet:minimize-window', (event) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win && !win.isDestroyed() && win !== petWin) {
        win.minimize();
      }
    });

    ipcMain.handle('pet:toggle-maximize-window', (event) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed() || win === petWin) return false;
      if (win === gameWin) {
        return toggleGameWindowMaximize();
      }
      if (win.isMaximized()) {
        win.unmaximize();
        return false;
      }
      win.maximize();
      return true;
    });

    ipcMain.on('pet:close-window', (event) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win && !win.isDestroyed() && win !== petWin) {
        win.close();
      }
    });

    ipcMain.handle('pet:copy-image', (_event, dataUrl) => {
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        return false;
      }
      try {
        const img = nativeImage.createFromDataURL(dataUrl);
        if (img.isEmpty()) return false;
        clipboard.writeImage(img);
        return true;
      } catch {
        return false;
      }
    });

    ipcMain.on('pet:broadcast', (event, data) => {
      if (data && data.event) {
        broadcastAll(data.event, data.payload, event.sender.id);
      }
    });

    writePidFile(getPetPidFile(app.getPath('userData')), process.pid);

    const initLifecycle = getLifecycleState({
      projectRoot: PROJECT_ROOT,
      stateDir: app.getPath('userData'),
    });
    followAgyLifecycle = initLifecycle.enabled;
    if (rebuildTrayMenu) rebuildTrayMenu();
    if (followAgyLifecycle) {
      startWatcher({
        projectRoot: PROJECT_ROOT,
        stateDir: app.getPath('userData'),
      });
      syncAutoCloseTimer(true);
    }

    agyMonitor = createAgyMonitor({
      pollIntervalSec: 45,
      onUpdate: (snapshot) => {
        broadcastAll('agy-usage-update', snapshot, -1);
        updateTrayTooltip(snapshot);
      },
    });
    agyMonitor.start();
  });
}

app.on('will-quit', () => {
  if (lifecycleTimer) {
    clearInterval(lifecycleTimer);
    lifecycleTimer = null;
  }
  removePidFile(getPetPidFile(app.getPath('userData')), process.pid);
  if (tray) {
    try {
      tray.destroy();
    } catch {
      // ignore tray destroy errors
    }
    tray = null;
  }
  if (agyMonitor) {
    agyMonitor.stop();
    agyMonitor = null;
  }
  if (staticServer) {
    try {
      staticServer.close();
    } catch {
      // ignore close errors
    }
    staticServer = null;
  }
});

app.on('window-all-closed', () => {
  // Keep alive in tray on Windows unless explicitly quit
});
