const { contextBridge, ipcRenderer } = require('electron');

if (process.argv.includes('--private-window')) {
  addEventListener('DOMContentLoaded', () => document.documentElement.classList.add('private'));
}

contextBridge.exposeInMainWorld('browser', {
  run: (name, id, value) => ipcRenderer.send('command', name, id, value),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  groups: (action, name, value) => ipcRenderer.invoke('groups', action, name, value),
  suggest: (text) => ipcRenderer.invoke('suggest', text),
  sites: (action) => ipcRenderer.invoke('sites', action),
  capture: (which) => ipcRenderer.invoke('capture', which),
  deliver: (action, bytes, name) => ipcRenderer.invoke('deliver', action, bytes, name),
  onState: (callback) => ipcRenderer.on('state', (_e, state) => callback(state)),
  onSuggestions: (callback) => ipcRenderer.on('suggestions', (_e, id, items) => callback(id, items)),
  onLayoutMenu: (callback) => ipcRenderer.on('layout-menu', (_e, layout) => callback(layout)),
  onBadge: (callback) => ipcRenderer.on('badge', (_e, pane) => callback(pane)),
  onMarked: (callback) => ipcRenderer.on('marked', (_e, index) => callback(index)),
  onFocusAddress: (callback) => ipcRenderer.on('focus-address', (_e, id) => callback(id)),
});
