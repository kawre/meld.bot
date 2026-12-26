import assert from 'node:assert/strict'

export default {
  name: 'a follow-up lets the message being written finish',
  seen: 'agy, 2026-12-26: a follow-up cut the reply off in the middle of a list and the piece stayed in the chat as a whole message.',
  accounts: {
    async antigravity({ type, n, text }, { state, wait, say, end }) {
      if (type === 'cancel') return void (state.cut = true)
      if (n > 1) {
        say('Reply to: ' + text, '2')
        return end()
      }
      for (const piece of ['Both are going on:', ' **hidden', ' files**', ' and the logo.']) {
        if (state.cut) return end('cancelled')
        say(piece, '1')
        await wait(60)
      }
      end()
    },
  },
  async play(app) {
    app.ask('How is it going?')
    await app.writes()
    app.steer('Release it at the end')
    await app.finished()
    assert.deepEqual(app.screen, [
      '> How is it going?', 'Both are going on: **hidden files** and the logo.',
      '> Release it at the end', 'Reply to: Release it at the end',
    ])
  },
}
