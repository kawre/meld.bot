import assert from 'node:assert/strict'

export default {
  name: 'dopisek zamyka okno z pytaniem o zgodę i nic nie wykonuje',
  seen: 'Protokół ACP wymaga odpowiedzi „cancelled” na wiszące prośby; bez niej agent czeka bez końca.',
  accounts: {
    antigravity({ type, n, outcome, text }, { state, end, say, askPermission }) {
      if (type === 'permission') state.outcome = outcome.outcome
      if (type === 'permission' || type === 'cancel') {
        state[type] = true
        if (state.permission && state.cancel) state.end('cancelled')
        return
      }
      state.end = end
      if (n === 1) {
        say('Usuwam plik.')
        return askPermission()
      }
      say('Zgoda: ' + state.outcome + '. ' + text, '2')
      end()
    },
  },
  permission: (_, signal) => new Promise((resolve) => signal.addEventListener('abort', () => resolve('all'))),
  async play(app) {
    app.ask('Posprzątaj')
    await app.sees('Usuwam plik.')
    app.steer('Nic nie usuwaj')
    await app.finished()
    assert.equal(app.screen.at(-1), 'Zgoda: cancelled. Nic nie usuwaj')
  },
}
