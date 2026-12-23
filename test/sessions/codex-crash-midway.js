import assert from 'node:assert/strict'

export default {
  name: 'a program crash keeps the notes and the follow-up, and "Retry" works',
  seen: 'The account process ends halfway: a program update, out of memory, closed by the system.',
  accounts: {
    chatgpt({ type, text }, { say, end, die }) {
      if (type === 'steer') return die()
      if (text === 'Begin') return say('Working.', 'commentary')
      say('Reply to: ' + text)
      end()
    },
  },
  async play(app) {
    app.ask('Begin')
    await app.sees('Working.')
    app.steer('Add a chart')
    await app.finished()
    assert.deepEqual(app.screen, ['> Begin', '~ Working.', '> Add a chart', '! ChatGPT stopped working. Try again.'])
    await app.retry()
    await app.finished()
    assert.deepEqual(app.screen, ['> Begin', '~ Working.', '> Add a chart', 'Reply to: Add a chart'])
  },
}
