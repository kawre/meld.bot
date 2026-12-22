import assert from 'node:assert/strict'

export default {
  name: 'spóźniony dopisek staje się następnym pytaniem',
  seen: 'codex 0.179.0, 2026-12-22: turn/steer po końcu tury zwraca „no active turn to steer”.',
  accounts: {
    chatgpt({ type, text }, { state, say, end, no }) {
      if (type === 'steer') {
        no('no active turn to steer')
        say('Pierwsza odpowiedź', 'final_answer')
        return end()
      }
      if (text === 'Pytanie') return say('Zaczynam.', 'commentary')
      say('Odpowiedź na: ' + text, 'final_answer')
      end()
    },
  },
  async play(app) {
    app.ask('Pytanie')
    await app.sees('Zaczynam.')
    app.steer('I jeszcze jedno')
    await app.finished()
    assert.deepEqual(app.screen, ['> Pytanie', '~ Zaczynam.', 'Pierwsza odpowiedź', '> I jeszcze jedno', 'Odpowiedź na: I jeszcze jedno'])
  },
}
