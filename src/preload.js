const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browser', {
  run: (name, id, value) => ipcRenderer.send('command', name, id, value),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  onState: (callback) => ipcRenderer.on('state', (_e, state) => callback(state)),
  onFocusAddress: (callback) => ipcRenderer.on('focus-address', (_e, id) => callback(id)),
});
