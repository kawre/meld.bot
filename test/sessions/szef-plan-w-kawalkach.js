import assert from 'node:assert/strict'

export default {
  name: 'plan szefa podzielony na kawałki nie trafia na ekran',
  seen: 'Modele piszą zdanie przed JSON-em mimo zakazu, a agy oddaje tekst po kilka znaków.',
  agent: 'meldbot',
  accounts: {
    antigravity({ n, text }, { say, end }) {
      const plan = 'Zlecam to Lunie.\n\n```json\n{"zadania":[{"agent":"luna","zadanie":"hasło"}]}\n```'
      const answer = n === 1 ? plan : text.includes('Wyniki zespołu') ? 'Całość' : 'Hasło Luny'
      for (const piece of answer.match(/[^]{1,3}/g)) say(piece, String(n))
      end()
    },
  },
  async play(app) {
    app.ask('Wymyśl hasło')
    await app.finished()
    assert.deepEqual(app.screen, ['> Wymyśl hasło', '~ Zlecam to Lunie.', '[luna: done]', 'Całość'])
  },
}
