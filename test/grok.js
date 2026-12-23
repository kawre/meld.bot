// A fake key provider for tests of streaming and saving settings.
import { ChatError } from '../core/ports.js'

/** @returns {import('../core/ports.js').Provider} */
export const createGrok = ({ fetch: request } = {}) => ({
  id: 'grok',
  label: 'Grok',
  fields: [
    { name: 'apiKey', label: 'Klucz API', type: 'secret', required: true, placeholder: 'xai-…', env: 'XAI_API_KEY', boundTo: 'baseUrl' },
    { name: 'model', label: 'Model name', type: 'text', default: 'grok-4.7', env: 'MELDBOT_MODEL' },
    { name: 'baseUrl', label: 'API address', type: 'url', default: 'https://api.grok.com/v1', env: 'MELDBOT_BASE_URL' },
  ],
  note: 'The key is encrypted on this computer.',
  link: { label: 'Create a key', url: 'https://console.x.ai' },

  async reply({ messages, think, instructions }, { apiKey, baseUrl, model }, signal) {
    let response
    try {
      response = await request(`${baseUrl}/responses`, {
        method: 'POST',
        redirect: 'error',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify({
          model,
          input: messages.map(toInput),
          instructions,
          reasoning: { effort: think ? 'high' : 'low' },
          store: false,
          stream: true,
        }),
        signal,
      })
    } catch {
      throw new ChatError('network', 'Could not connect to the model. Check the connection and try again.')
    }
    if (!response.ok) throw await explain(response)
    return read(response.body)
  },
})

function toInput({ role, text, files }) {
  if (role === 'assistant') return { role, content: text }
  const content = files.map(({ name, kind, data }) =>
    kind === 'image'
      ? { type: 'input_image', image_url: data, detail: 'auto' }
      : { type: 'input_text', text: `File "${name}":\n\n${data}` },
  )
  if (text) content.push({ type: 'input_text', text })
  return { role, content }
}

async function* read(body) {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      const event = JSON.parse(data)
      switch (event.type) {
        case 'response.output_text.delta':
        case 'response.refusal.delta':
          yield event.delta
          break
        case 'response.completed':
          return
        case 'response.incomplete':
          throw new ChatError('model', 'The reply was cut off because it reached the length limit.')
        case 'response.failed':
        case 'error': {
          const reason = event.response?.error?.message ?? event.error?.message ?? event.message
          throw new ChatError('model', `The model interrupted the reply${reason ? `: ${reason}` : '.'}`)
        }
      }
    }
  }
  // Without a final event the reply is cut off.
  throw new ChatError('network', 'The connection to the model was interrupted. Retry the reply.')
}

async function explain(response) {
  const raw = await response.text().catch(() => '')
  let detail = ''
  try {
    const { error } = JSON.parse(raw)
    detail = typeof error === 'string' ? error : (error?.message ?? '')
  } catch {
    // The response is not JSON; the status code is enough.
  }
  // Grok reports a bad key with code 400.
  if (response.status === 401 || /incorrect api key|invalid api key/i.test(detail)) {
    return new ChatError('setup', 'The API key was rejected. Check it in the settings.')
  }
  if (response.status === 429) return new ChatError('limit', 'The request limit was exceeded. Try again in a moment.')
  return new ChatError('model', `The model returned error ${response.status}${detail ? `: ${detail.slice(0, 300)}` : '.'}`)
}
