import assert from 'node:assert/strict'

export default {
  name: 'a late follow-up becomes the next question',
  seen: 'codex 0.179.0, 2026-12-22: turn/steer after the turn ends returns "no active turn to steer".',
  accounts: {
    chatgpt({ type, text }, { state, say, end, no }) {
      if (type === 'steer') {
        no('no active turn to steer')
        say('First reply', 'final_answer')
        return end()
      }
      if (text === 'Question') return say('Starting.', 'commentary')
      say('Reply to: ' + text, 'final_answer')
      end()
    },
  },
  async play(app) {
    app.ask('Question')
    await app.sees('Starting.')
    app.steer('And one more thing')
    await app.finished()
    assert.deepEqual(app.screen, ['> Question', '~ Starting.', 'First reply', '> And one more thing', 'Reply to: And one more thing'])
  },
}
