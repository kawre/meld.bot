import assert from 'node:assert/strict'

export default {
  name: 'after a stop the old reply does not enter the new one',
  seen: 'A program can deliver text even after an abort; it must not end up under the next question.',
  accounts: {
    async chatgpt({ type, text }, { state, print, wait, say, end }) {
      if (type === 'cancel') {
        const old = state.thread
        await wait(30)
        return print({ method: 'item/completed', params: { threadId: old, item: { type: 'agentMessage', text: 'LATE' } } })
      }
      if (type === 'steer') return
      if (text === 'First') return say('Working.', 'commentary')
      await wait(80)
      say('Second reply')
      end()
    },
  },
  async play(app) {
    app.ask('First')
    await app.sees('Working.')
    app.steer('Follow-up')
    await app.stop()
    assert.deepEqual(app.screen, ['> First', '~ Working.', '! Reply stopped.', '> Follow-up'])
    app.ask('Second')
    await app.finished()
    assert.equal(app.screen.at(-1), 'Second reply')
    assert.ok(!app.screen.join().includes('LATE'))
  },
}
