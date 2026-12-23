import assert from 'node:assert/strict'

export default {
  name: 'a follow-up during thinking does not hang the chat',
  seen: 'agy 1.6.1, 2026-12-22: a second session/prompt next to the first ended the first and never got an answer.',
  accounts: {
    antigravity({ type, n, text }, { state, end, ok, say }) {
      if (type === 'cancel') return state.finish?.('cancelled')
      if (state.finish) return state.finish('end_turn')
      state.finish = (reason) => {
        state.finish = null
        end(reason)
      }
      if (n === 1) return say('Thinking about a cat', '1')
      say('Reply to: ' + text, '2')
      state.finish('end_turn')
    },
  },
  async play(app) {
    app.ask('Write about a cat')
    await app.sees('Thinking about a cat')
    app.steer('Make it a dog')
    await app.finished()
    assert.deepEqual(app.screen, ['> Write about a cat', 'Thinking about a cat', '> Make it a dog', 'Reply to: Make it a dog'])
  },
}
