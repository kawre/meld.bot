import assert from 'node:assert/strict'

export default {
  name: 'a follow-up during a search does not throw away the results',
  seen: 'Claude Code 2.1.353, 2026-12-22: priority "now" interrupts the tool, "next" waits for its result.',
  accounts: {
    async claude({ type, id, priority, text }, { state, wait, say, search, found, heard, end }) {
      if (type === 'prompt') {
        say('Looking up prices.')
        return search()
      }
      state.lost = priority !== 'next'
      await wait(20)
      found()
      heard(id)
      say((state.lost ? 'I lost the results' : 'Price: 5 zł') + ', ' + text)
      end('')
    },
  },
  async play(app) {
    app.ask('How much is bread?')
    await app.sees('Looking up prices.')
    app.steer('and a roll too')
    await app.finished()
    assert.deepEqual(app.screen, ['> How much is bread?', '~ Looking up prices.', '> and a roll too', 'Price: 5 zł, and a roll too'])
  },
}
