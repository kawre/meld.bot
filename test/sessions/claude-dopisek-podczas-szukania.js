import assert from 'node:assert/strict'

export default {
  name: 'dopisek w trakcie szukania nie wyrzuca wyników',
  seen: 'Claude Code 2.1.353, 2026-12-22: priorytet „now” przerywa narzędzie, „next” czeka na jego wynik.',
  accounts: {
    async claude({ type, id, priority, text }, { state, wait, say, search, found, heard, end }) {
      if (type === 'prompt') {
        say('Szukam cen.')
        return search()
      }
      state.lost = priority !== 'next'
      await wait(20)
      found()
      heard(id)
      say((state.lost ? 'Straciłem wyniki' : 'Cena: 5 zł') + ', ' + text)
      end('')
    },
  },
  async play(app) {
    app.ask('Ile kosztuje chleb?')
    await app.sees('Szukam cen.')
    app.steer('a także bułka')
    await app.finished()
    assert.deepEqual(app.screen, ['> Ile kosztuje chleb?', '~ Szukam cen.', '> a także bułka', 'Cena: 5 zł, a także bułka'])
  },
}
