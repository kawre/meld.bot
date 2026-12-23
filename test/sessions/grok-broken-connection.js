import assert from 'node:assert/strict'

export default {
  name: 'a broken stream is an error with the text kept, not a complete reply',
  seen: 'Losing the network halfway through a reply ends the stream without a "completed" event.',
  accounts: {
    grok: async () => new Response('data: {"type":"response.output_text.delta","delta":"First part"}\n\n'),
  },
  async play(app) {
    app.ask('Tell me')
    await app.finished()
    assert.deepEqual(app.screen, ['> Tell me', 'First part', '! The connection to the model was interrupted. Retry the reply.'])
  },
}
