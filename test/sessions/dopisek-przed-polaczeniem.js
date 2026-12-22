import assert from 'node:assert/strict'

export default {
  name: 'dopisek wysłany, zanim konto się połączy, nie ginie',
  seen: 'Pierwsze uruchomienie programu trwa kilka sekund i użytkownik zdąży coś dopisać.',
  accounts: {
    chatgpt({ type, id, text }, { say, heard, end }) {
      if (type === 'prompt') return
      heard(id)
      say('Uwzględniam: ' + text)
      end()
    },
  },
  async play(app) {
    app.ask('Zrób plan')
    app.steer('na weekend')
    await app.finished()
    assert.deepEqual(app.screen, ['> Zrób plan', '> na weekend', 'Uwzględniam: na weekend'])
  },
}
