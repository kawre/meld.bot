import assert from 'node:assert/strict'

export default {
  name: 'two follow-ups in a row arrive in order',
  seen: 'The second follow-up comes before Claude reads the first, so the first result does not end the reply.',
  accounts: {
    claude({ type, id, text }, { state, print, say, heard, end }) {
      if (type === 'prompt') return print({ type: 'system', subtype: 'init' })
      state.queue = [...(state.queue ?? []), { id, text }]
      if (state.queue.length < 2) return
      end('')
      heard(state.queue[0].id)
      say('cut off in the mid')
      end('cut off in the mid')
      heard(state.queue[1].id)
      say('Including: ' + state.queue.map(({ text }) => text).join(', '))
      end('')
    },
  },
  async play(app) {
    app.ask('Make a list')
    while (!app.turn.accepted) await app.sees('')
    app.steer('milk')
    app.steer('bread')
    await app.finished()
    assert.deepEqual(app.screen, ['> Make a list', '> milk', '> bread', 'Including: milk, bread'])
  },
}
