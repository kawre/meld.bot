const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  callUser: () => ipcRenderer.send('call-user'),
  // Okno samego tunelu SSH ma tylko jeden serwer.
  ...(process.argv.includes('--meldbot-servers') && {
    openServers: (why) => ipcRenderer.send('open-servers', why),
    listServers: () => ipcRenderer.invoke('list-servers'),
    pickServer: (id) => ipcRenderer.send('pick-server', id),
    nameServer: (name) => ipcRenderer.send('name-server', name),
  }),
})
