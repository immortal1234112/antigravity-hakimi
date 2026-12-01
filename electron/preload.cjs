const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPet', {
  isDesktop: true,
  setIgnoreMouseEvents: (ignore) => {
    ipcRenderer.send('pet:set-ignore-mouse', Boolean(ignore));
  },
  getWindowPosition: () => ipcRenderer.invoke('pet:get-position'),
  setWindowPosition: (x, y, persist = false) => {
    ipcRenderer.send('pet:set-position', { x, y, persist });
  },
  dragStart: () => {
    ipcRenderer.send('pet:drag-start');
  },
  dragMove: () => {
    ipcRenderer.send('pet:drag-move');
  },
  dragEnd: () => {
    ipcRenderer.send('pet:drag-end');
  },
  getDockEdge: () => ipcRenderer.invoke('pet:get-dock-edge'),
  dockToEdge: (edge) => {
    ipcRenderer.send('pet:dock-edge', edge);
  },
  setPetSize: (size) => {
    ipcRenderer.send('pet:set-pet-size', size);
  },
  openPanel: (tab = 'settings', preset = null) => {
    ipcRenderer.send('pet:open-panel', { tab, preset });
  },
  openGame: () => {
    ipcRenderer.send('pet:open-game');
  },
  openAlarm: (style, quotaAlert = null) => {
    ipcRenderer.send('pet:open-alarm', { style, quotaAlert });
  },
  minimizeCurrentWindow: () => {
    ipcRenderer.send('pet:minimize-window');
  },
  toggleMaximizeCurrentWindow: () => ipcRenderer.invoke('pet:toggle-maximize-window'),
  closeCurrentWindow: () => {
    ipcRenderer.send('pet:close-window');
  },
  copyImageDataUrl: (dataUrl) => ipcRenderer.invoke('pet:copy-image', dataUrl),
  getAgyUsage: () => ipcRenderer.invoke('agy:get-usage'),
  refreshAgyUsage: () => ipcRenderer.invoke('agy:refresh-usage'),
  setAgyPollInterval: (seconds) => {
    ipcRenderer.send('agy:set-poll-interval', seconds);
  },
  getAgyLifecycleState: () => ipcRenderer.invoke('agy:get-lifecycle-state'),
  setAgyLifecycleEnabled: (enabled) =>
    ipcRenderer.invoke('agy:set-lifecycle-enabled', Boolean(enabled)),
  getQuotaAlert: () => ipcRenderer.invoke('pet:get-quota-alert'),
  broadcast: (event, payload) => {
    ipcRenderer.send('pet:broadcast', { event, payload });
  },
  onSync: (callback) => {
    const handler = (_event, data) => {
      if (data && data.event) {
        callback(data.event, data.payload);
      }
    };
    ipcRenderer.on('pet:sync', handler);
    return () => ipcRenderer.removeListener('pet:sync', handler);
  },
});
