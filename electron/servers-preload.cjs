const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('servers', {
  call: (name, value) => ipcRenderer.invoke('servers', name, value),
})
