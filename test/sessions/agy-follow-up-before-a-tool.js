import assert from 'node:assert/strict'

export default {
  name: 'a follow-up sent during a note interrupts the work right after that note',
  seen: 'Protects against waiting for the whole reply when only a note is being written.',
  accounts: {
    async antigravity({ type, n, text }, { state, wait, say, search, end }) {
      if (type === 'cancel') return state.end('cancelled')
      if (n > 1) {
        say('Reply to: ' + text, '3')
        return end()
      }
      state.end = end
      say('Let me look', '1')
      await wait(100)
      say(' that up.', '1')
      search()
    },
  },
  async play(app) {
    app.ask('What are the versions?')
    await app.writes()
    app.steer('Only Node.js')
    await app.finished()
    assert.deepEqual(app.screen, ['> What are the versions?', '~ Let me look that up.', '> Only Node.js', 'Reply to: Only Node.js'])
  },
}
