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
