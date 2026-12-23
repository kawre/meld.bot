const { contextBridge, ipcRenderer } = require('electron')

// Od razu, żeby okno nie mignęło innym motywem.
const theme = ipcRenderer.sendSync('get-theme')

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  ...(theme && { theme }),
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  callUser: () => ipcRenderer.send('call-user'),
  // Okno samego tunelu SSH ma tylko jeden serwer.
  ...(process.argv.includes('--meldbot-servers') && {
    openServers: (why) => ipcRenderer.send('open-servers', why),
    listServers: () => ipcRenderer.invoke('list-servers'),
    measureServer: (id) => ipcRenderer.invoke('measure-server', id),
    pickServer: (id) => ipcRenderer.send('pick-server', id),
    nameServer: (name) => ipcRenderer.send('name-server', name),
  }),
})
