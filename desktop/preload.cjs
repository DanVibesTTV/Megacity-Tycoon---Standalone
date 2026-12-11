// The only bridge between the game page and the desktop app. The page sees window.megacityDesktop
// and nothing else of Electron or Node. A future Steamworks bridge (achievements, overlay,
// lobbies) would be added here the same way.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('megacityDesktop', {
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (settings) => ipcRenderer.invoke('settings:set', settings),
  onSettingsChanged: (fn) => { ipcRenderer.on('settings:changed', (_e, state) => fn(state)); },
  quit: () => ipcRenderer.invoke('app:quit'),
  version: () => ipcRenderer.invoke('app:version'),
  // Opens an https link in the default browser (used by "Send feedback").
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  // Check for updates (desktop/updater.js). Each call answers with the update state.
  updates: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    onChange: (fn) => { ipcRenderer.on('update:changed', (_e, info) => fn(info)); },
  },
});
