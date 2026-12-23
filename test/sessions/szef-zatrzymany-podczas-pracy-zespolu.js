import assert from 'node:assert/strict'

export default {
  name: 'zatrzymanie kończy pracę całego zespołu',
  seen: 'Po zatrzymaniu karta zespołu wiecznie pokazywała „pracuje”.',
  agent: 'meldbot',
  accounts: {
    chatgpt({ type, text }, { say, end }) {
      if (type !== 'prompt') return
      if (text.includes('Twoje zadanie')) return say('Czytam.', 'commentary')
      say('{"zadania":[{"agent":"atlas","zadanie":"plan"}]}')
      end()
    },
  },
  async play(app) {
    app.ask('Zaplanuj')
    await app.sees('Czytam.')
    await app.stop()
    assert.deepEqual(app.screen, ['> Zaplanuj', '[atlas: failed]', '! Odpowiedź zatrzymana.'])
  },
}
