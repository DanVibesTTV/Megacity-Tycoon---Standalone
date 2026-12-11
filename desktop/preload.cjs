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
});
