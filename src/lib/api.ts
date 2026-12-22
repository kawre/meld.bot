import type { Assignment, Chat, Message, Part, ProviderDetails, Status } from '../types'

const PASSWORD = 'meldbot.password'
let password = ''
try {
  password = localStorage.getItem(PASSWORD) ?? ''
} catch {
  // Zablokowany zapis: hasło trzeba podać po każdym uruchomieniu.
}

// W przeglądarce API jest pod tym samym adresem. Aplikacja mobilna podaje adres komputera i fetch, który umie czytać strumień.
let origin = ''
let request: typeof fetch = (...args) => fetch(...args)
export function connect(options: { origin: string; fetch: typeof fetch }) {
  origin = options.origin
  request = options.fetch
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
    response = await request(origin + path, {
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
      navigator.onLine === false
        ? 'Brak internetu. Ponów po odzyskaniu połączenia.'
        : 'Nie udało się połączyć z serwerem. Ponów za chwilę.',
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
      return { ready: false, editable: false, locked: true, protected: true, provider: '', agents: {}, providers: [] }
    }
    throw error
  }
}

export async function getProviderDetails(id: string): Promise<ProviderDetails> {
  return (await call(`/api/providers/${id}`)).json()
}

export async function saveSettings(provider: string, values: Record<string, string>): Promise<Status> {
  return (await call('/api/settings', { provider, values })).json()
}

/** Zapisuje podanych agentów; `null` usuwa własnego. */
export async function saveTeam(agents: Record<string, Assignment | null>): Promise<Status> {
  return (await call('/api/settings', { agents })).json()
}

/** Dopisuje wiadomość do trwającej odpowiedzi. Uwzględnienie potwierdza dopiero jej strumień. */
export async function steerReply(chat: string, { id, role, text, files }: Message) {
  await call('/api/steer', { chat, message: { id, role, text, files } })
}

/** Oddaje kolejne zdarzenia odpowiedzi. */
export async function* streamReply(
  chat: string,
  agent: Chat['agent'],
  messages: Message[],
  think: boolean,
  signal: AbortSignal,
  onAccepted: () => void,
): AsyncGenerator<Part> {
  const history = messages
    .filter(({ text, files }) => text || files?.length)
    .map(({ role, text, files }) => ({ role, text, files }))
  const response = await call('/api/chat', { chat, agent, messages: history, think }, signal)
  const broken = () => new ApiError('Połączenie zostało przerwane. Ponów odpowiedź.')
  if (signal.aborted) {
    await response.body?.cancel().catch(() => {})
    return
  }
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) throw broken()
  // API otwiera strumień dopiero po przyjęciu żądania przez adapter dostawcy.
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    onAccepted()
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw broken()
      })
      // Bez zdarzenia końcowego odpowiedź jest urwana.
      if (done) throw broken()
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const event = JSON.parse(line.slice(5))
        if (event.type === 'done') return
        if (event.type === 'error') throw new ApiError(event.error, event.code)
        yield event
      }
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
}
