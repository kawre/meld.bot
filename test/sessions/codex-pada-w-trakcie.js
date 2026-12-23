import assert from 'node:assert/strict'

export default {
  name: 'awaria programu zachowuje komunikaty i dopisek, a „Ponów” działa',
  seen: 'Proces konta kończy się w połowie pracy: aktualizacja programu, brak pamięci, zamknięcie przez system.',
  accounts: {
    chatgpt({ type, text }, { say, end, die }) {
      if (type === 'steer') return die()
      if (text === 'Zacznij') return say('Pracuję.', 'commentary')
      say('Odpowiedź na: ' + text)
      end()
    },
  },
  async play(app) {
    app.ask('Zacznij')
    await app.sees('Pracuję.')
    app.steer('Dodaj wykres')
    await app.finished()
    assert.deepEqual(app.screen, ['> Zacznij', '~ Pracuję.', '> Dodaj wykres', '! ChatGPT przestało działać. Ponów.'])
    await app.retry()
    await app.finished()
    assert.deepEqual(app.screen, ['> Zacznij', '~ Pracuję.', '> Dodaj wykres', 'Odpowiedź na: Dodaj wykres'])
  },
}
