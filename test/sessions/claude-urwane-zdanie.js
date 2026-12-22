import assert from 'node:assert/strict'

export default {
  name: 'przerwana odpowiedź nie zostawia urwanego zdania',
  seen: 'Claude Code 2.1.353, 2026-12-22: po dopisku z priorytetem „now” przychodził urwany tekst i wynik „success”.',
  accounts: {
    claude({ type, id, priority, text }, { print, say, heard, end }) {
      if (type === 'prompt') return print({ type: 'system', subtype: 'init' })
      if (priority !== 'now') return end('Długie opowiadanie o kocie, którego nikt już nie chce.')
      say('Na ulicy Różanej mieszkał ko')
      end('Na ulicy Różanej mieszkał ko')
      heard(id)
      say('Odpowiedź na: ' + text)
      end('Odpowiedź na: ' + text)
    },
  },
  async play(app) {
    app.ask('Napisz o kocie')
    while (!app.turn.accepted) await app.sees('')
    app.steer('Jednak o psie')
    await app.finished()
    assert.deepEqual(app.screen, ['> Napisz o kocie', '> Jednak o psie', 'Odpowiedź na: Jednak o psie'])
  },
}
