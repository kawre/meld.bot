import assert from 'node:assert/strict'

export default {
  name: 'dopisek w fazie myślenia nie zawiesza rozmowy',
  seen: 'agy 1.6.1, 2026-12-22: drugi session/prompt obok pierwszego kończył pierwszy i nigdy nie dostawał odpowiedzi.',
  accounts: {
    antigravity({ type, n, text }, { state, end, ok, say }) {
      if (type === 'cancel') return state.finish?.('cancelled')
      if (state.finish) return state.finish('end_turn')
      state.finish = (reason) => {
        state.finish = null
        end(reason)
      }
      if (n === 1) return say('Myślę o kocie', '1')
      say('Odpowiedź na: ' + text, '2')
      state.finish('end_turn')
    },
  },
  async play(app) {
    app.ask('Napisz o kocie')
    await app.sees('Myślę o kocie')
    app.steer('Jednak o psie')
    await app.finished()
    assert.deepEqual(app.screen, ['> Napisz o kocie', 'Myślę o kocie', '> Jednak o psie', 'Odpowiedź na: Jednak o psie'])
  },
}
