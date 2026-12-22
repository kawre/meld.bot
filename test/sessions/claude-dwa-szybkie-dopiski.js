import assert from 'node:assert/strict'

export default {
  name: 'dwa dopiski jeden po drugim docierają w kolejności',
  seen: 'Drugi dopisek przychodzi, zanim Claude przeczyta pierwszy, więc pierwszy wynik nie kończy odpowiedzi.',
  accounts: {
    claude({ type, id, text }, { state, print, say, heard, end }) {
      if (type === 'prompt') return print({ type: 'system', subtype: 'init' })
      state.queue = [...(state.queue ?? []), { id, text }]
      if (state.queue.length < 2) return
      end('')
      heard(state.queue[0].id)
      say('urwane w pó')
      end('urwane w pó')
      heard(state.queue[1].id)
      say('Uwzględniam: ' + state.queue.map(({ text }) => text).join(', '))
      end('')
    },
  },
  async play(app) {
    app.ask('Zrób listę')
    while (!app.turn.accepted) await app.sees('')
    app.steer('mleko')
    app.steer('chleb')
    await app.finished()
    assert.deepEqual(app.screen, ['> Zrób listę', '> mleko', '> chleb', 'Uwzględniam: mleko, chleb'])
  },
}
