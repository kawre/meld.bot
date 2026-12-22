import assert from 'node:assert/strict'

export default {
  name: 'konto bez dopisywania dostaje pytanie ponownie, z tym, co już powiedziało',
  seen: 'API Groka nie przyjmuje wiadomości w trakcie odpowiedzi.',
  accounts: {
    grok: async (_, { body, signal }) => {
      const { input } = JSON.parse(body)
      const encoder = new TextEncoder()
      const event = (data) => encoder.encode('data: ' + JSON.stringify(data) + '\n\n')
      const say = (delta) => event({ type: 'response.output_text.delta', delta })
      return new Response(new ReadableStream({
        start(controller) {
          if (input.length === 1) {
            controller.enqueue(say('Dawno temu kot'))
            signal.addEventListener('abort', () => controller.error(signal.reason))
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
    app.ask('Bajka')
    await app.sees('Dawno temu kot')
    app.steer('o psie')
    await app.finished()
    assert.deepEqual(app.screen, ['> Bajka', 'Dawno temu kot', '> o psie', 'user:Bajka | assistant:Dawno temu kot | user:o psie'])
  },
}
