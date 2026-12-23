import assert from 'node:assert/strict'

export default {
  name: "stopping ends the whole team's work",
  seen: 'After a stop the team card showed "working" forever.',
  agent: 'meldbot',
  accounts: {
    chatgpt({ type, text }, { say, end }) {
      if (type !== 'prompt') return
      if (text.includes('Your task')) return say('Reading.', 'commentary')
      say('{"tasks":[{"agent":"atlas","task":"plan"}]}')
      end()
    },
  },
  async play(app) {
    app.ask('Plan it')
    await app.sees('Reading.')
    await app.stop()
    assert.deepEqual(app.screen, ['> Plan it', '[atlas: failed]', '! Reply stopped.'])
  },
}
