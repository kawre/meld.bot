import assert from 'node:assert/strict'

export default {
  name: 'zerwany strumień to błąd z zachowanym tekstem, nie pełna odpowiedź',
  seen: 'Utrata sieci w połowie odpowiedzi kończy strumień bez zdarzenia „completed”.',
  accounts: {
    grok: async () => new Response('data: {"type":"response.output_text.delta","delta":"Pierwsza część"}\n\n'),
  },
  async play(app) {
    app.ask('Opowiedz')
    await app.finished()
    assert.deepEqual(app.screen, ['> Opowiedz', 'Pierwsza część', '! Połączenie z modelem zostało przerwane. Ponów odpowiedź.'])
  },
}
