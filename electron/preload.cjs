const { contextBridge, ipcRenderer } = require('electron')

// Right away, so the window does not flash in the wrong theme.
const theme = ipcRenderer.sendSync('get-theme')
const language = ipcRenderer.sendSync('get-language')

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  ...(process.argv.includes('--meldbot-here') && { here: true }),
  ...(theme && { theme }),
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  ...(language && { language }),
  setLanguage: (language) => ipcRenderer.send('language', language),
  notify: (notice) => ipcRenderer.send('notify', notice),
  onOpenChat: (listener) => {
    const open = (_event, chat) => listener(chat)
    ipcRenderer.on('open-chat', open)
    return () => ipcRenderer.off('open-chat', open)
  },
  callUser: () => ipcRenderer.send('call-user'),
  // The window of the SSH tunnel alone has just one server.
  ...(process.argv.includes('--meldbot-servers') && {
    openServers: (why) => ipcRenderer.send('open-servers', why),
    listServers: () => ipcRenderer.invoke('list-servers'),
    measureServer: (id) => ipcRenderer.invoke('measure-server', id),
    pickServer: (id) => ipcRenderer.send('pick-server', id),
    nameServer: (name) => ipcRenderer.send('name-server', name),
  }),
})
