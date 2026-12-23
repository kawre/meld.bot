import type { Answer, Assignment, HubEvent, ProviderDetails, Status } from '../types.ts'

const PASSWORD = 'meldbot.password'
const PATIENCE = 60_000
let password = ''
try {
  password = localStorage.getItem(PASSWORD) ?? ''
} catch {
  // Zablokowany zapis: hasło trzeba podać po każdym uruchomieniu.
}

// W przeglądarce API jest pod tym samym adresem. Aplikacja mobilna podaje adres komputera i fetch, który umie czytać strumień.
export let origin = ''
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

/** Kod dostępu zapisany na tym urządzeniu. */
export const getPassword = () => password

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
      return { ready: false, editable: false, locked: true, protected: true, safe: false, rev: 0, provider: '', agents: {}, providers: [] }
    }
    throw error
  }
}

export async function getProviderDetails(id: string): Promise<ProviderDetails> {
  return (await call(`/api/providers/${id}`)).json()
}

/** `rev` to wersja ustawień, na której pracował użytkownik; nowsza na serwerze odrzuca zapis. */
export async function saveSettings(provider: string, values: Record<string, string>, rev: number): Promise<Status> {
  return (await call('/api/settings', { provider, values, rev })).json()
}

/** Zapisuje podanych agentów; `null` usuwa własnego. */
export async function saveTeam(agents: Record<string, Assignment | null>): Promise<Status> {
  return (await call('/api/settings', { agents })).json()
}

/** Polecenie dla wspólnego serwera, np. `send` albo `rename`. */
export async function command<T = object>(name: string, body: object): Promise<T> {
  const controller = new AbortController()
  // Bez limitu wiadomość wysłana tuż przed utratą zasięgu czekałaby bez końca.
  const timer = setTimeout(() => controller.abort(), PATIENCE)
  try {
    return await (await call(`/api/${name}`, body, controller.signal)).json()
  } finally {
    clearTimeout(timer)
  }
}

export const answerAsk = (id: string, answer: Answer) => command('answer', { id, answer })

/** Zmiany ze wspólnego serwera, zaczynając od wszystkiego, co nowsze niż `since`. Kończy się razem z połączeniem. */
export async function* watch({ store, since }: { store?: string; since: number }, signal: AbortSignal, onSign: () => void): AsyncGenerator<HubEvent> {
  const from = store ? `?store=${encodeURIComponent(store)}&since=${since}` : ''
  const response = await call(`/api/events${from}`, undefined, signal)
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) throw new ApiError('Serwer nie jest Meldbotem.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  // Zdarzenie może mieć wiele megabajtów, więc kawałki łączymy dopiero, gdy przyjdzie koniec linii.
  let pieces: string[] = []
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      onSign()
      const lines = decoder.decode(value, { stream: true }).split('\n')
      pieces.push(lines[0])
      for (const next of lines.slice(1)) {
        const line = pieces.join('')
        pieces = [next]
        if (line.startsWith('data:')) yield JSON.parse(line.slice(5))
      }
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
}
