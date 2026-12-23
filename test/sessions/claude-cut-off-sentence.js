import assert from 'node:assert/strict'

export default {
  name: 'an interrupted reply leaves no cut-off sentence',
  seen: 'Claude Code 2.1.353, 2026-12-22: after a follow-up with priority "now" came a cut-off text and a "success" result.',
  accounts: {
    claude({ type, id, priority, text }, { print, say, heard, end }) {
      if (type === 'prompt') return print({ type: 'system', subtype: 'init' })
      if (priority !== 'now') return end('A long story about a cat that nobody wants any more.')
      say('On Rose Street there lived a ca')
      end('On Rose Street there lived a ca')
      heard(id)
      say('Reply to: ' + text)
      end('Reply to: ' + text)
    },
  },
  async play(app) {
    app.ask('Write about a cat')
    while (!app.turn.accepted) await app.sees('')
    app.steer('Make it a dog')
    await app.finished()
    assert.deepEqual(app.screen, ['> Write about a cat', '> Make it a dog', 'Reply to: Make it a dog'])
  },
}
