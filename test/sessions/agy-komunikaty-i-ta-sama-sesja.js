import assert from 'node:assert/strict'

export default {
  name: 'komunikaty z pracy nie zlewają się z odpowiedzią i nie zrywają sesji',
  seen: 'agy 1.6.1, 2026-12-22: kolejne wiadomości zaczynały się od pustych linii i sklejały w jeden dymek.',
  accounts: {
    antigravity({ n, session, blocks }, { say, search, end }) {
      if (n > 1) {
        say(session + ', bloków: ' + blocks, '9')
        return end()
      }
      say('Szukam wersji Node.js.', '1')
      search()
      say('\n\nTeraz szuk', '2')
      say('am wersji Pythona.', '2')
      search()
      say('\n\nNode.js 26,', '3')
      say(' Python 3.15.', '3')
      end()
    },
  },
  async play(app) {
    app.ask('Jakie są wersje?')
    await app.finished()
    app.ask('Dzięki')
    await app.finished()
    assert.deepEqual(app.screen, [
      '> Jakie są wersje?', '~ Szukam wersji Node.js.', '~ Teraz szukam wersji Pythona.', 'Node.js 26, Python 3.15.',
      // Ta sama sesja i sama nowa wiadomość, bez przesyłania historii od nowa.
      '> Dzięki', 'sesja1, bloków: 1',
    ])
  },
}
