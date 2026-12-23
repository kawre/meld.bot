const { contextBridge, ipcRenderer } = require('electron')

const language = ipcRenderer.sendSync('get-language')

contextBridge.exposeInMainWorld('servers', {
  platform: process.platform,
  ...(language && { language }),
  call: (name, value) => ipcRenderer.invoke('servers', name, value),
})
