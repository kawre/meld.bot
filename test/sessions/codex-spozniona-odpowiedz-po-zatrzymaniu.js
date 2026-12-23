import assert from 'node:assert/strict'

export default {
  name: 'po zatrzymaniu stara odpowiedź nie wchodzi do nowej',
  seen: 'Program potrafi oddać tekst jeszcze po przerwaniu; nie może trafić pod następne pytanie.',
  accounts: {
    async chatgpt({ type, text }, { state, print, wait, say, end }) {
      if (type === 'cancel') {
        const old = state.thread
        await wait(30)
        return print({ method: 'item/completed', params: { threadId: old, item: { type: 'agentMessage', text: 'SPÓŹNIONE' } } })
      }
      if (type === 'steer') return
      if (text === 'Pierwsze') return say('Pracuję.', 'commentary')
      await wait(80)
      say('Druga odpowiedź')
      end()
    },
  },
  async play(app) {
    app.ask('Pierwsze')
    await app.sees('Pracuję.')
    app.steer('Dopisek')
    await app.stop()
    assert.deepEqual(app.screen, ['> Pierwsze', '~ Pracuję.', '! Odpowiedź zatrzymana.', '> Dopisek'])
    app.ask('Drugie')
    await app.finished()
    assert.equal(app.screen.at(-1), 'Druga odpowiedź')
    assert.ok(!app.screen.join().includes('SPÓŹNIONE'))
  },
}
