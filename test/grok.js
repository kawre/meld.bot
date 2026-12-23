// Atrapa dostawcy na klucz do testów strumieniowania i zapisu ustawień.
import { ChatError } from '../core/ports.js'

/** @returns {import('../core/ports.js').Provider} */
export const createGrok = ({ fetch: request } = {}) => ({
  id: 'grok',
  label: 'Grok',
  fields: [
    { name: 'apiKey', label: 'Klucz API', type: 'secret', required: true, placeholder: 'xai-…', env: 'XAI_API_KEY', boundTo: 'baseUrl' },
    { name: 'model', label: 'Nazwa modelu', type: 'text', default: 'grok-4.7', env: 'MELDBOT_MODEL' },
    { name: 'baseUrl', label: 'Adres API', type: 'url', default: 'https://api.grok.com/v1', env: 'MELDBOT_BASE_URL' },
  ],
  note: 'Klucz jest szyfrowany na tym komputerze.',
  link: { label: 'Utwórz klucz', url: 'https://console.x.ai' },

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
      throw new ChatError('network', 'Nie udało się połączyć z modelem. Sprawdź połączenie i ponów.')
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
      : { type: 'input_text', text: `Plik „${name}”:\n\n${data}` },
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
          throw new ChatError('model', 'Odpowiedź została ucięta, bo osiągnęła limit długości.')
        case 'response.failed':
        case 'error': {
          const reason = event.response?.error?.message ?? event.error?.message ?? event.message
          throw new ChatError('model', `Model przerwał odpowiedź${reason ? `: ${reason}` : '.'}`)
        }
      }
    }
  }
  // Bez zdarzenia końcowego odpowiedź jest urwana.
  throw new ChatError('network', 'Połączenie z modelem zostało przerwane. Ponów odpowiedź.')
}

async function explain(response) {
  const raw = await response.text().catch(() => '')
  let detail = ''
  try {
    const { error } = JSON.parse(raw)
    detail = typeof error === 'string' ? error : (error?.message ?? '')
  } catch {
    // Odpowiedź nie jest JSON-em, wystarczy kod.
  }
  // Grok zgłasza błędny klucz kodem 400.
  if (response.status === 401 || /incorrect api key|invalid api key/i.test(detail)) {
    return new ChatError('setup', 'Klucz API został odrzucony. Sprawdź go w ustawieniach.')
  }
  if (response.status === 429) return new ChatError('limit', 'Przekroczono limit zapytań. Spróbuj za chwilę.')
  return new ChatError('model', `Model zwrócił błąd ${response.status}${detail ? `: ${detail.slice(0, 300)}` : '.'}`)
}
