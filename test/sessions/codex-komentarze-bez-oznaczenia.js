import assert from 'node:assert/strict'

export default {
  name: 'komentarze z pracy rozpoznajemy także bez oznaczenia modelu',
  seen: 'Schemat codex 0.179.0: starsze modele nie podają „phase”, więc nie można na nim polegać.',
  accounts: {
    chatgpt(event, { say, search, end, print }) {
      print('ostrzeżenie, które nie jest JSON-em')
      say('Sprawdzam dokumentację.')
      search()
      say('Szukam przykładu.', 'commentary')
      search()
      say('Gotowe.')
      end()
    },
  },
  async play(app) {
    app.ask('Jak to działa?')
    await app.finished()
    assert.deepEqual(app.screen, ['> Jak to działa?', '~ Sprawdzam dokumentację.', '~ Szukam przykładu.', 'Gotowe.'])
  },
}
