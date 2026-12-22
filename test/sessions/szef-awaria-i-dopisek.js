import assert from 'node:assert/strict'

export default {
  name: 'dopisek trafia do zespołu i podsumowania, choć konto jednej osoby padło',
  seen: 'Trzy konta pracują naraz i jedno przestaje działać w środku zadania.',
  agent: 'meldbot',
  team: { luna: 'chatgpt', byte: 'antigravity' },
  accounts: {
    claude({ text }, { say, end }) {
      const plan = { wiadomosc: 'Zlecam Byte i Lunie.', zadania: [{ agent: 'byte', zadanie: 'kod' }, { agent: 'luna', zadanie: 'tekst' }] }
      say(text.includes('Wyniki zespołu')
        ? 'Podsumowanie; po angielsku: ' + text.includes('Po angielsku') + '; awaria: ' + text.includes('przestało działać')
        : JSON.stringify(plan))
      end('')
    },
    chatgpt({ type, id, text }, { say, search, heard, end }) {
      if (type === 'prompt') return say('Szukam rymów.', 'commentary')
      heard(id)
      say('Wynik Luny, ' + (text.includes('Po angielsku') ? 'po angielsku' : 'po polsku'), 'final_answer')
      end()
    },
    antigravity: (event, { die }) => die(),
  },
  async play(app) {
    app.ask('Zróbcie stronę')
    await app.sees('Szukam rymów.')
    await app.sees('przestało działać')
    app.steer('Po angielsku')
    await app.finished()
    assert.deepEqual(app.screen, [
      '> Zróbcie stronę', '~ Zlecam Byte i Lunie.', '[byte: failed, luna: done]', '> Po angielsku',
      'Podsumowanie; po angielsku: true; awaria: true',
    ])
    const { team } = app.messages.find((message) => message.team)
    assert.deepEqual(team[1].notes, ['Szukam rymów.'])
    assert.equal(team[1].text, 'Wynik Luny, po angielsku')
  },
}
