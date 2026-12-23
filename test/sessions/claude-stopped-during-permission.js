import assert from 'node:assert/strict'

let closed = false
let open
const opened = new Promise((resolve) => (open = resolve))

export default {
  name: 'stopping closes the permission dialog',
  seen: 'A late "Allow" must not run a command from a reply the user has already stopped.',
  accounts: {
    claude({ type }, { say, search, askPermission, end }) {
      if (type !== 'prompt') return end('Ran despite the stop.')
      say('Deleting the files.')
      search('p')
      askPermission('Remove-Item *')
    },
  },
  permission: (_tool, signal) =>
    new Promise((resolve) => {
      signal.addEventListener('abort', () => {
        closed = true
        resolve('all')
      })
      open()
    }),
  async play(app) {
    app.ask('Clean up')
    await app.sees('Deleting the files.')
    await opened
    await app.stop()
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.ok(closed)
    assert.doesNotMatch(app.screen.join(), /Ran despite/)
  },
}
