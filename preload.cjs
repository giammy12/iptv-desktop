const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('iptv', {
  platform: 'desktop',
  desktopShell: true,
  loadData: () => ipcRenderer.invoke('data:load'),
  saveData: (data) => ipcRenderer.invoke('data:save', data),
  loadProgress: () => ipcRenderer.invoke('progress:load'),
  saveProgress: (progress) => ipcRenderer.invoke('progress:save', progress),
  loadMediaFavorites: () => ipcRenderer.invoke('media-favorites:load'),
  saveMediaFavorites: (items) => ipcRenderer.invoke('media-favorites:save', items),
  authRegister: (input) => ipcRenderer.invoke('auth:register', input),
  authLogin: (input) => ipcRenderer.invoke('auth:login', input),
  authRestore: () => ipcRenderer.invoke('auth:restore'),
  authLogout: () => ipcRenderer.invoke('auth:logout'),
  fetchText: (url) => ipcRenderer.invoke('source:fetch-text', url),
  probeStream: (url, options) => ipcRenderer.invoke('stream:probe', url, options),
  setStreamHeaders: (url, headers) => ipcRenderer.invoke('stream:set-headers', url, headers),
  pickM3u: () => ipcRenderer.invoke('source:pick-m3u'),
  pickEpg: () => ipcRenderer.invoke('source:pick-epg'),
  tmdbRequest: (endpoint, params) => ipcRenderer.invoke('tmdb:request', endpoint, params),
  vodResolve: (input) => ipcRenderer.invoke('vod:resolve', input),
  getSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  setWindowFullscreen: (value) => ipcRenderer.invoke('window:fullscreen', value),
  onWindowFullscreenChange: (listener) => {
    const handler = (_event, value) => listener(Boolean(value))
    ipcRenderer.on('window:fullscreen-changed', handler)
    return () => ipcRenderer.removeListener('window:fullscreen-changed', handler)
  },
})
