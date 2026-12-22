import type { Chat, Message, Status } from '../types'

const PASSWORD = 'meldbot.password'
let password = ''
try {
  password = localStorage.getItem(PASSWORD) ?? ''
} catch {
  // Zablokowany zapis: hasło trzeba podać po każdym uruchomieniu.
}

export function setPassword(value: string) {
  password = value
  try {
    if (value) localStorage.setItem(PASSWORD, value)
    else localStorage.removeItem(PASSWORD)
  } catch {
    // jw.
  }
}

export class ApiError extends Error {
  readonly code: string
  constructor(message: string, code = 'network') {
    super(message)
    this.code = code
  }
}

async function call(path: string, body?: unknown, signal?: AbortSignal) {
  let response: Response
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(password && { authorization: `Bearer ${encodeURIComponent(password)}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch {
    throw new ApiError(
      navigator.onLine
        ? 'Nie udało się połączyć z serwerem. Ponów za chwilę.'
        : 'Brak internetu. Ponów po odzyskaniu połączenia.',
    )
  }
  if (!response.ok) {
    const { error, code } = await response.json().catch(() => ({}))
    throw new ApiError(error ?? `Serwer zwrócił błąd ${response.status}.`, code ?? 'server')
  }
  return response
}

export async function getStatus(): Promise<Status> {
  try {
    return await (await call('/api/status')).json()
  } catch (error) {
    if (error instanceof ApiError && error.code === 'password') {
      return { ready: false, editable: false, locked: true, protected: true, baseUrl: '', model: '' }
    }
    throw error
  }
}

export async function saveSettings(settings: { apiKey: string; baseUrl: string; model: string }): Promise<Status> {
  return (await call('/api/settings', settings)).json()
}

/** Oddaje kolejne fragmenty odpowiedzi modelu. */
export async function* streamReply(messages: Message[], think: boolean, signal: AbortSignal, agent: Chat['agent']): AsyncGenerator<string> {
  const history = messages
    .filter(({ text, files }) => text || files?.length)
    .map(({ role, text, files }) => ({ role, text, files }))
  const response = await call('/api/chat', { messages: history, think, agent }, signal)
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  const broken = () => new ApiError('Połączenie zostało przerwane. Ponów odpowiedź.')

  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw broken()
      })
      // Bez zdarzenia końcowego odpowiedź jest urwana.
      if (done) throw broken()
      buffer += value
      const lines = buffer.split('\n')
      buffer = lines.pop()!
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
            throw new ApiError('Odpowiedź została ucięta, bo osiągnęła limit długości.', 'model')
          case 'response.failed':
          case 'error': {
            const reason = event.response?.error?.message ?? event.error?.message ?? event.message
            throw new ApiError(`Model przerwał odpowiedź${reason ? `: ${reason}` : '.'}`, 'model')
          }
        }
      }
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
}
