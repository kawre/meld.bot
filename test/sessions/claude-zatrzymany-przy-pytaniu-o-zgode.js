import assert from 'node:assert/strict'

let closed = false

export default {
  name: 'zatrzymanie zamyka okno z pytaniem o zgodę',
  seen: 'Spóźnione „Zezwól” nie może uruchomić polecenia z odpowiedzi, którą użytkownik już zatrzymał.',
  accounts: {
    claude({ type }, { say, search, askPermission, end }) {
      if (type !== 'prompt') return end('Uruchomiono mimo zatrzymania.')
      say('Usuwam pliki.')
      search('p')
      askPermission('Remove-Item *')
    },
  },
  permission: (_tool, signal) =>
    new Promise((resolve) => signal.addEventListener('abort', () => {
      closed = true
      resolve('all')
    })),
  async play(app) {
    app.ask('Posprzątaj')
    await app.sees('Usuwam pliki.')
    await app.stop()
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.ok(closed)
    assert.doesNotMatch(app.screen.join(), /Uruchomiono/)
  },
}
