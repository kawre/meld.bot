const { contextBridge, ipcRenderer } = require('electron')

const language = ipcRenderer.sendSync('get-language')

contextBridge.exposeInMainWorld('connecting', {
  platform: process.platform,
  ...(language && { language }),
  read: () => ipcRenderer.invoke('connection'),
  onChange: (listener) => void ipcRenderer.on('connection', (_event, state) => listener(state)),
  drawn: () => ipcRenderer.send('connection-drawn'),
  retry: () => ipcRenderer.send('connection-retry'),
  choose: () => ipcRenderer.send('connection-choose'),
})
