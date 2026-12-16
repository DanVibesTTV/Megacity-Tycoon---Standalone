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
  // Benchmark (Settings → Graphics): anonymous system info, the results file and its folder.
  benchmark: {
    system: () => ipcRenderer.invoke('benchmark:system'),
    save: (lines) => ipcRenderer.invoke('benchmark:save', lines),
    openFolder: () => ipcRenderer.invoke('benchmark:open-folder'),
  },
  // Check for updates (desktop/updater.js). Each call answers with the update state.
  updates: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    onChange: (fn) => { ipcRenderer.on('update:changed', (_e, info) => fn(info)); },
  },
  // Streamer Mode (desktop/streamer/service.js). The answers never carry the Lumia key or a Twitch
  // token; revealLumiaKey() is only called when the player clicks the eye icon.
  streamer: {
    get: () => ipcRenderer.invoke('streamer:get'),
    set: (patch) => ipcRenderer.invoke('streamer:set', patch),
    setLumiaKey: (key) => ipcRenderer.invoke('streamer:lumia-key', key),
    revealLumiaKey: () => ipcRenderer.invoke('streamer:lumia-key-reveal'),
    testLumia: () => ipcRenderer.invoke('streamer:lumia-test'),
    twitchLogin: (which) => ipcRenderer.invoke('streamer:twitch-login', which),
    twitchCancel: (which) => ipcRenderer.invoke('streamer:twitch-cancel', which),
    twitchLogout: (which) => ipcRenderer.invoke('streamer:twitch-logout', which),
    alert: (msg) => ipcRenderer.invoke('streamer:alert', msg),
    predict: (msg) => ipcRenderer.invoke('streamer:predict', msg),
    onChange: (fn) => { ipcRenderer.on('streamer:changed', (_e, state) => fn(state)); },
  },
});
