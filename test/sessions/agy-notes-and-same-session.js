import assert from 'node:assert/strict'

export default {
  name: 'progress notes do not merge with the reply and do not break the session',
  seen: 'agy 1.6.1, 2026-12-22: consecutive messages began with blank lines and stuck together in one bubble.',
  accounts: {
    antigravity({ n, session, blocks }, { say, search, end }) {
      if (n > 1) {
        say(session + ', blocks: ' + blocks, '9')
        return end()
      }
      say('Looking up the Node.js version.', '1')
      search()
      say('\n\nNow look', '2')
      say('ing up the Python version.', '2')
      search()
      say('\n\nNode.js 26,', '3')
      say(' Python 3.15.', '3')
      end()
    },
  },
  async play(app) {
    app.ask('What are the versions?')
    await app.finished()
    app.ask('Thanks')
    await app.finished()
    assert.deepEqual(app.screen, [
      '> What are the versions?', '~ Looking up the Node.js version.', '~ Now looking up the Python version.', 'Node.js 26, Python 3.15.',
      // The same session and just the date and the new message, without resending the history.
      '> Thanks', 'session1, blocks: 2',
    ])
  },
}
