'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('switchboardDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
  getDisplays: () => ipcRenderer.invoke('switchboard:get-displays'),
  openExternalDisplay: (opts) => ipcRenderer.invoke('switchboard:open-external-display', opts),
  closeExternalDisplay: () => ipcRenderer.invoke('switchboard:close-external-display'),
  getDesktopCaptureSources: () => ipcRenderer.invoke('switchboard:get-capture-sources'),
  selectCaptureSource: (sourceId) => ipcRenderer.invoke('switchboard:select-capture-source', sourceId),
  pickRecordingFolder: () => ipcRenderer.invoke('switchboard:pick-recording-folder'),
  setAlwaysOnTop: (onTop) => ipcRenderer.invoke('switchboard:set-always-on-top', Boolean(onTop)),
  minimizeWindow: () => ipcRenderer.invoke('switchboard:minimize-window'),
  setConfirmOnClose: (confirm) => ipcRenderer.invoke('switchboard:set-confirm-on-close', Boolean(confirm)),
  getLanConfig: () => ipcRenderer.invoke('switchboard:get-lan-config'),
  setLanAccess: (enabled) => ipcRenderer.invoke('switchboard:set-lan-access', Boolean(enabled)),
}));

// Forward transferred MessagePorts from Electron main utilityProcess safely into the isolated renderer world
const omtPortListeners = new Set();
ipcRenderer.on('omt:port', (event, payload) => {
  const port = event && Array.isArray(event.ports) ? event.ports[0] : null;
  if (!port) return;
  const id = payload && typeof payload.id === 'string' ? payload.id : '';
  // Use window.postMessage scoped to the current origin so contextIsolation + sandbox transfer the MessagePort cleanly
  try {
    const targetOrigin =
      window.location && window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '*';
    window.postMessage({ __switchboardOmtPort: true, id }, targetOrigin, [port]);
  } catch {
    try {
      port.close();
    } catch {
      // ignore
    }
  }
});

contextBridge.exposeInMainWorld('switchboardOmt', Object.freeze({
  isAvailable: () => true,
  getStatus: () => ipcRenderer.invoke('omt:get-status'),
  discover: (discoveryServer) =>
    ipcRenderer.invoke('omt:discover', typeof discoveryServer === 'string' ? discoveryServer : ''),
  setDiscoveryServer: (server) =>
    ipcRenderer.invoke('omt:set-discovery-server', typeof server === 'string' ? server : ''),
  connect: (payload) => ipcRenderer.invoke('omt:connect', {
    id: payload && typeof payload.id === 'string' ? payload.id : '',
    source: payload && typeof payload.source === 'string' ? payload.source : '',
    discoveryServer:
      payload && typeof payload.discoveryServer === 'string' ? payload.discoveryServer : undefined,
  }),
  disconnect: (id) => ipcRenderer.invoke('omt:disconnect', typeof id === 'string' ? id : ''),
  onPort: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const onMessage = (ev) => {
      const expectedOrigin =
        window.location && window.location.origin && window.location.origin !== 'null'
          ? window.location.origin
          : '';
      if (
        ev.source !== window ||
        (expectedOrigin && ev.origin !== expectedOrigin) ||
        !ev.data ||
        ev.data.__switchboardOmtPort !== true ||
        !ev.ports ||
        !ev.ports[0]
      ) {
        return;
      }
      handler({ id: String(ev.data.id || '') }, ev.ports[0]);
    };
    window.addEventListener('message', onMessage);
    omtPortListeners.add(onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      omtPortListeners.delete(onMessage);
    };
  },
  onStatus: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('omt:status', listener);
    return () => {
      ipcRenderer.removeListener('omt:status', listener);
    };
  },
  startSender: (payload) => ipcRenderer.invoke('omt:start-sender', {
    id: payload && typeof payload.id === 'string' ? payload.id : '',
    name: payload && typeof payload.name === 'string' ? payload.name : '',
    quality: payload && Number.isFinite(Number(payload.quality)) ? Number(payload.quality) : 0,
  }),
  sendFrame: (payload) => {
    if (!payload || !payload.buffer) return;
    ipcRenderer.send('omt:send-frame', {
      id: typeof payload.id === 'string' ? payload.id : '',
      width: Number(payload.width) || 0,
      height: Number(payload.height) || 0,
      fps: Number(payload.fps) || 30,
      buffer: payload.buffer,
    });
  },
  stopAll: () => ipcRenderer.invoke('omt:stop-all'),
}));

// Narrow Bible (.bib) IPC surface — only the four required methods, nothing else
contextBridge.exposeInMainWorld('api', Object.freeze({
  importBible: () => ipcRenderer.invoke('bible:import'),
  listBibles: () => ipcRenderer.invoke('bible:list'),
  loadBible: (id) => ipcRenderer.invoke('bible:load', typeof id === 'string' ? id : ''),
  removeBible: (id) => ipcRenderer.invoke('bible:remove', typeof id === 'string' ? id : ''),
}));


