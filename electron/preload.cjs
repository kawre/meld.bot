const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  callUser: () => ipcRenderer.send('call-user'),
  // Okno samego tunelu SSH ma tylko jeden serwer.
  ...(process.argv.includes('--meldbot-servers') && { openServers: (renew) => ipcRenderer.send('open-servers', renew === true) }),
})
