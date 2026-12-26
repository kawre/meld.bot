import assert from 'node:assert/strict'

export default {
  name: 'an account that takes no follow-ups is asked again, with what it has already said',
  seen: 'The Grok API takes no messages during a reply.',
  accounts: {
    grok: async (_, { body, signal }) => {
      const { input } = JSON.parse(body)
      const encoder = new TextEncoder()
      const event = (data) => encoder.encode('data: ' + JSON.stringify(data) + '\n\n')
      const say = (delta) => event({ type: 'response.output_text.delta', delta })
      return new Response(new ReadableStream({
        start(controller) {
          if (input.length === 1) {
            controller.enqueue(say('Once upon a time'))
            signal.addEventListener('abort', () => controller.error(signal.reason))
            setTimeout(() => {
              if (signal.aborted) return
              controller.enqueue(say(' a cat'))
              controller.enqueue(event({ type: 'response.completed' }))
              controller.close()
            }, 150)
            return
          }
          const said = input.map(({ role, content }) => role + ':' + (content[0].text ?? content)).join(' | ')
          controller.enqueue(say(said))
          controller.enqueue(event({ type: 'response.completed' }))
          controller.close()
        },
      }))
    },
  },
  async play(app) {
    app.ask('A story')
    await app.writes()
    app.steer('about a dog')
    await app.finished()
    assert.deepEqual(app.screen, ['> A story', 'Once upon a time a cat', '> about a dog', 'user:A story | assistant:Once upon a time a cat | user:about a dog'])
  },
}
