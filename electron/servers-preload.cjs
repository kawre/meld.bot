const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('servers', {
  platform: process.platform,
  call: (name, value) => ipcRenderer.invoke('servers', name, value),
})
