import type { Assignment, HubEvent, ProviderDetails, Quota, Status } from '../types.ts'

const PASSWORD = 'meldbot.password'
const PATIENCE = 60_000
/** Serwer, z którym rozmawia urządzenie. Adres i kod są razem, więc kod jednego serwera nie trafi do drugiego. */
export type Connection = { readonly origin: string; password: string; readonly fetch: typeof fetch }

/** W przeglądarce API jest pod tym samym adresem. Telefon ma wiele serwerów, więc zawsze podaje własne połączenie. */
export const here: Connection = { origin: '', password: '', fetch: (...args) => fetch(...args) }
try {
  here.password = localStorage.getItem(PASSWORD) ?? ''
} catch {
  // Zablokowany zapis: hasło trzeba podać po każdym uruchomieniu.
}

export function setPassword(value: string) {
  here.password = value
  try {
    if (value) localStorage.setItem(PASSWORD, value)
    else localStorage.removeItem(PASSWORD)
  } catch {
    // jw.
  }
}

/** Kod dostępu zapisany na tym urządzeniu. */
export const getPassword = () => here.password

export class ApiError extends Error {
  readonly code: string
  constructor(message: string, code = 'network') {
    super(message)
    this.code = code
  }
}

async function call(path: string, body?: unknown, signal?: AbortSignal, { origin, password, fetch }: Connection = here) {
  let response: Response
  try {
    response = await fetch(origin + path, {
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

export async function getLimits(id: string, signal: AbortSignal): Promise<Quota> {
  return (await call(`/api/limits/${id}`, undefined, signal)).json()
}

export async function getStatus(to?: Connection): Promise<Status> {
  try {
    return await (await call('/api/status', undefined, undefined, to)).json()
  } catch (error) {
    if (error instanceof ApiError && error.code === 'password') {
      return { ready: false, editable: false, locked: true, protected: true, safe: false, rev: 0, provider: '', agents: {}, providers: [] }
    }
    throw error
  }
}

export async function getProviderDetails(id: string, to?: Connection): Promise<ProviderDetails> {
  return (await call(`/api/providers/${id}`, undefined, undefined, to)).json()
}

/** Serwer pobiera program konta; może to potrwać kilka minut, więc bez limitu czasu. */
export async function downloadProgram(provider: string): Promise<void> {
  await call('/api/download', { provider })
}

/** Zaczyna logowanie do konta na serwerze. `code` wpisuje się na stronie; bez niego to strona podaje kod. */
export const startSignIn = (provider: string) => command<{ url: string; code: string | null }>('sign-in', { provider })
export const signInState = (provider: string) => command<{ state: 'none' | 'waiting' | 'done' | 'failed' }>('sign-in-state', { provider })
export const enterSignInCode = (provider: string, code: string) => command('sign-in-code', { provider, code })

/** `rev` to wersja ustawień, na której pracował użytkownik; nowsza na serwerze odrzuca zapis. */
export async function saveSettings(provider: string, values: Record<string, string>, rev: number): Promise<Status> {
  return (await call('/api/settings', { provider, values, rev })).json()
}

/** Zapisuje podanych agentów; `null` usuwa własnego. */
export async function saveTeam(agents: Record<string, Assignment | null>, to?: Connection): Promise<Status> {
  return (await call('/api/settings', { agents }, undefined, to)).json()
}

/** Polecenie dla wspólnego serwera, np. `send` albo `rename`. */
export async function command<T = object>(name: string, body: object, to?: Connection): Promise<T> {
  const controller = new AbortController()
  // Bez limitu wiadomość wysłana tuż przed utratą zasięgu czekałaby bez końca.
  const timer = setTimeout(() => controller.abort(), PATIENCE)
  try {
    return await (await call(`/api/${name}`, body, controller.signal, to)).json()
  } finally {
    clearTimeout(timer)
  }
}

/** Zmiany ze wspólnego serwera, zaczynając od wszystkiego, co nowsze niż `since`. Kończy się razem z połączeniem. */
export async function* watch({ store, since }: { store?: string; since: number }, signal: AbortSignal, onSign: () => void, to?: Connection): AsyncGenerator<HubEvent> {
  const from = store ? `?store=${encodeURIComponent(store)}&since=${since}` : ''
  const response = await call(`/api/events${from}`, undefined, signal, to)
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
