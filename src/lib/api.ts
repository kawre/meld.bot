import { fromServer, t } from '../i18n/index.ts'
import type { Adapters, Apps, Assignment, BotLook, BrowserEvent, DesktopEvent, DesktopInput, Dictation, DictationModel, FoundApp, HubEvent, LiveSpeech, Memory, ProviderDetails, Quota, Shared, SpeechSettings, Status, ThreadNotes, Token, Tokens, Update, Voices } from '../types.ts'

const PASSWORD = 'meldbot.password'
const PATIENCE = 60_000
/** The server the device talks to. The address and code go together, so one server's code cannot reach another. */
export type Connection = { readonly origin: string; password: string; readonly fetch: typeof fetch; clientName?: string; onToken?(token: string): void }

function clientName(): string | undefined {
  if (typeof document === 'undefined') return
  const agent = navigator.userAgent
  const os = /Android|iPhone|iPad|Windows|Macintosh|Linux/.exec(agent)?.[0] ?? ''
  const browser = /Firefox|Chrome|Safari/.exec(agent)?.[0] ?? 'Meldbot'
  const app = agent.includes('Electron/') ? 'Meldbot' : agent.includes('Edg/') ? 'Edge' : browser
  return [app, os].join(' ').trim()
}

/** In a browser the API is at the same address. A phone has many servers, so it always passes its own connection. */
export const here: Connection = { origin: '', password: '', fetch: (...args) => fetch(...args), clientName: clientName(), onToken: setPassword }
try {
  here.password = localStorage.getItem(PASSWORD) ?? ''
} catch {
  // Storage is blocked: the password must be entered on every start.
}

export function setPassword(value: string) {
  here.password = value
  try {
    if (value) localStorage.setItem(PASSWORD, value)
    else localStorage.removeItem(PASSWORD)
  } catch {
    // As above.
  }
}

/** The access code saved on this device. */
export const getPassword = () => here.password

export class ApiError extends Error {
  readonly code: string
  constructor(message: string, code = 'network') {
    super(message)
    this.code = code
  }
}

export const isDeviceToken = (value: string) => value.startsWith('mdb_')

async function call(path: string, body?: unknown, signal?: AbortSignal, { origin, password, fetch, clientName }: Connection = here) {
  let response: Response
  try {
    response = await fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(clientName && { 'x-meldbot-client': clientName }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(password && { authorization: `Bearer ${encodeURIComponent(password)}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch {
    throw new ApiError(
      navigator.onLine === false
        ? t('No internet. Try again once you are back online.')
        : t('Could not connect to the server. Try again in a moment.'),
    )
  }
  if (!response.ok) {
    const { error, code } = await response.json().catch(() => ({}))
    throw new ApiError(fromServer(error ?? `The server returned error ${response.status}.`), code ?? 'server')
  }
  return response
}

export async function controlBrowser(chat: string, agent: string, token: string, point?: { x: number; y: number }, to?: Connection) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    await call('/api/browser-control', { chat, agent, token, action: point ? 'click' : 'resume', ...point }, controller.signal, to)
  } finally {
    clearTimeout(timer)
  }
}

export async function getLimits(id: string, signal: AbortSignal, to?: Connection): Promise<Quota> {
  return (await call(`/api/limits/${id}`, undefined, signal, to)).json()
}

export async function connectDevice(code: string, to: Connection = here, signal?: AbortSignal): Promise<string> {
  if (!code || isDeviceToken(code)) return code
  try {
    const response = await call('/api/device-connect', { name: to.clientName }, signal, { ...to, password: code })
    const { token } = await response.json()
    return typeof token === 'string' && token ? token : code
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not-found') return code
    if (error instanceof ApiError && error.code === 'password') throw new ApiError(t('This code does not match this server.'), 'password')
    throw error
  }
}

export async function getStatus(to: Connection = here, signal?: AbortSignal): Promise<Status> {
  const password = to.password
  try {
    return await (await call('/api/status', undefined, signal, to)).json()
  } catch (error) {
    if (error instanceof ApiError && error.code === 'password') {
      if (password === to.password && isDeviceToken(password)) {
        to.password = ''
        to.onToken?.('')
      }
      return { ready: false, editable: false, locked: true, protected: true, safe: false, rev: 0, provider: '', agents: {}, providers: [] }
    }
    throw error
  }
}

export async function getProviderDetails(id: string, to?: Connection): Promise<ProviderDetails> {
  return (await call(`/api/providers/${id}`, undefined, undefined, to)).json()
}

export const getUpdate = async (to?: Connection): Promise<Update> => (await call('/api/update', undefined, AbortSignal.timeout(10000), to)).json()
export type Device = { id: string; name: string; current: boolean; online: boolean; lastLogin: number }
export const getDevices = async (to?: Connection): Promise<Device[]> => (await call('/api/devices', undefined, AbortSignal.timeout(10000), to)).json()
export const revokeDevice = (id: string, to?: Connection) => command<Device[]>('device-revoke', { id }, to)
export const pairDevice = (to?: Connection) => command<{ code: string; expiresAt: number }>('device-pair', {}, to)
export const askUpdate = (to?: Connection) => command<Update>('update', {}, to)

/** The server downloads the account's program; this can take a few minutes, so there is no time limit. */
export async function downloadProgram(provider: string, to?: Connection): Promise<void> {
  await call('/api/download', { provider }, undefined, to)
}

/** Starts signing in to an account on the server. `code` is typed on the page; without it, the page gives a code. */
export const startSignIn = (provider: string, to?: Connection) => command<{ url: string; code: string | null }>('sign-in', { provider }, to)
export const signInState = (provider: string, to?: Connection) => command<{ state: 'none' | 'waiting' | 'done' | 'failed' }>('sign-in-state', { provider }, to)
export const enterSignInCode = (provider: string, code: string, to?: Connection) => command('sign-in-code', { provider, code }, to)

/** `rev` is the version of the settings the user worked on; a newer one on the server rejects the save. */
export async function saveSettings(provider: string, values: Record<string, string>, rev: number, to?: Connection): Promise<Status> {
  return (await call('/api/settings', { provider, values, rev }, undefined, to)).json()
}

/** Saves the account and model of the agent, or of the workflow editor. */
export async function saveAgents(agents: Record<string, Assignment | { appearance: BotLook }>, to?: Connection): Promise<Status> {
  return (await call('/api/settings', { agents }, undefined, to)).json()
}

/** Saves the agent's instructions and skills. */
export async function saveShared(shared: Shared, to?: Connection): Promise<Status> {
  return (await call('/api/settings', { shared }, undefined, to)).json()
}

export const getMemory = async (to?: Connection): Promise<Memory> => (await call('/api/memory', undefined, undefined, to)).json()
/** `before` is the text the user worked on; when the agent has remembered something since, the save is rejected. */
export const saveMemory = (text: string, before: string, to?: Connection) => command<Memory>('memory', { text, before }, to)
export const forgetFacts = (facts: string[], to?: Connection) => command<Memory>('memory-forget', { facts }, to)
export const getThreadNotes = async (chat: string, to?: Connection): Promise<ThreadNotes> => (await call(`/api/thread-notes/${chat}`, undefined, undefined, to)).json()
export const saveThreadNotes = (chat: string, { gist, text }: Pick<ThreadNotes, 'gist' | 'text'>, before: Pick<ThreadNotes, 'gist' | 'text'>, to?: Connection) =>
  command<ThreadNotes>('thread-notes', { chat, gist, text, before: { gist: before.gist, text: before.text } }, to)

export const getTokens = async (to?: Connection): Promise<Tokens> => (await call('/api/tokens', undefined, undefined, to)).json()
/** Adds a token or changes the one with this id. Without `value` its text stays as it was. */
export const saveToken = (token: Omit<Token, 'id' | 'at'> & { id?: string; value?: string; rev: number }, to?: Connection) => command<Tokens>('token-save', token, to)
export const enterToken = (id: string, value: string, to?: Connection) => command('token-enter', { id, value }, to)
export const removeToken = (id: string, rev: number, to?: Connection) => command<Tokens>('token-remove', { id, rev }, to)
/** Deletes tokens that can no longer be opened. */
export const resetTokens = (to?: Connection) => command<Tokens>('token-reset', {}, to)

export const getApps = async (to?: Connection): Promise<Apps> => (await call('/api/apps', undefined, undefined, to)).json()
/** Saves the key to Composio; an empty one forgets it. */
export const saveAppKey = (key: string, to?: Connection) => command<Apps>('app-key', { key }, to)
export const searchApps = (query: string, to?: Connection) => command<{ apps: FoundApp[] }>('app-search', { query }, to)
export const getAppLogo = async (app: string, to?: Connection): Promise<{ logo?: string }> =>
  (await call(`/api/app-logo/${encodeURIComponent(app)}`, undefined, AbortSignal.timeout(PATIENCE), to)).json()
/** Returns the page where the user signs in to the app. */
export const connectApp = (app: string, to?: Connection) => command<{ url: string }>('app-connect', { app }, to)
export const disconnectApp = (app: string, to?: Connection) => command<Apps>('app-disconnect', { app }, to)
export const allowApp = (app: string, change: { agent: string; on: boolean } | { label: string }, to?: Connection) => command<Apps>('app-allow', { app, ...change }, to)

export const getAdapters = async (to?: Connection): Promise<Adapters> => (await call('/api/adapters', undefined, undefined, to)).json()
/** Without an id it adds a new one. */
export const saveAdapter = (change: { kind: string; name: string; address: string } | { id: string; name?: string; address?: string } | { id: string; agent: string; on: boolean } | { id: string; asks: boolean }, to?: Connection) =>
  command<Adapters>('adapter-save', change, to)
export const removeAdapter = (id: string, to?: Connection) => command<Adapters>('adapter-remove', { id }, to)
/** Returns the page where the user agrees. */
export const signInAdapter = (id: string, to?: Connection) => command<{ url: string }>('adapter-sign-in', { id }, to)
export const finishAdapter = (id: string, answer: string, to?: Connection) => command<Adapters>('adapter-finish', { id, answer }, to)

export const getDictation = async (to?: Connection): Promise<Dictation> => (await call('/api/dictation', undefined, AbortSignal.timeout(PATIENCE), to)).json()
export const saveDictation = (settings: { url: string; key: string; model: string; language: string }, to?: Connection) => command<Dictation>('dictation-save', settings, to)
export const removeDictation = (to?: Connection) => command<Dictation>('dictation-remove', {}, to)
export async function getDictationModels(service: { url: string; key: string }, to?: Connection): Promise<DictationModel[]> {
  try {
    return (await command<{ models: DictationModel[] }>('dictation-models', service, to)).models
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not-found') return []
    throw error
  }
}
export const sendSpeech = (chunk: { id: string; seq: number; data?: string; end?: boolean }, to?: Connection) => command<LiveSpeech>('dictation-live', chunk, to, 15_000)
export const transcribe = async (data: string, to?: Connection) => (await command<{ text: string }>('transcribe', { data }, to, 180_000)).text
export const getSpeech = async (to?: Connection): Promise<SpeechSettings> => (await call('/api/speech', undefined, AbortSignal.timeout(PATIENCE), to)).json()
export const saveSpeech = (settings: { url: string; key: string; model: string; voice: string }, to?: Connection) => command<SpeechSettings>('speech-save', settings, to)
export async function getVoices(service: { url: string; key: string }, to?: Connection): Promise<Voices> {
  try {
    return await command<Voices>('speech-voices', service, to)
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not-found') return { voices: [], models: [] }
    throw error
  }
}
export const sampleSpeech = (settings: { text: string; url: string; key: string; model: string; voice: string }, to?: Connection) => command<{ data: string; type: string }>('speech-sample', settings, to, 120_000)
export const removeSpeech = (to?: Connection) => command<SpeechSettings>('speech-remove', {}, to)
/** Nothing when the service cannot speak, so the device has to. */
export async function speak(text: string, to?: Connection) {
  const { data, type } = await command<{ data?: string; type?: string }>('speak', { text }, to, 120_000)
  return data && type ? { data, type } : null
}

/** A command for the shared server, e.g. `send` or `rename`. */
export async function command<T = object>(name: string, body: object, to?: Connection, patience = PATIENCE): Promise<T> {
  const controller = new AbortController()
  // Without a limit, a message sent just before losing signal would wait forever.
  const timer = setTimeout(() => controller.abort(), patience)
  try {
    return await (await call(`/api/${name}`, body, controller.signal, to)).json()
  } finally {
    clearTimeout(timer)
  }
}

/** The original file of a PDF from a message. */
export const getPdf = async (id: string, to?: Connection) => (await call(`/api/pdf/${encodeURIComponent(id)}`, undefined, undefined, to)).arrayBuffer()

export async function getImage(id: string, signal = AbortSignal.timeout(PATIENCE), to?: Connection) {
  const response = await call(`/api/image/${encodeURIComponent(id)}`, undefined, signal, to)
  const data = await response.arrayBuffer().catch(() => {
    throw new ApiError(t('Could not connect to the server. Try again in a moment.'))
  })
  return { type: response.headers.get('content-type') || 'image/png', data }
}

/** The contents of an agent's file. */
export const fetchFile = (agent: string, id: string, to?: Connection) =>
  call(`/api/files/${agent}/${id}`, undefined, AbortSignal.timeout(PATIENCE), to)

/** Changes from the shared server, starting with everything newer than `since`. Ends together with the connection. */
export function watch({ store, since }: { store?: string; since: number }, signal: AbortSignal, onSign: () => void, to?: Connection) {
  const from = store ? `?store=${encodeURIComponent(store)}&since=${since}` : ''
  return follow<HubEvent>(`/api/events${from}`, signal, onSign, to)
}

/** The agents' browser in a chat, live: the given agent's or, without one, the last active one's. */
export function watchBrowser(chat: string, agent: string | undefined, signal: AbortSignal, onSign: () => void, to?: Connection) {
  const whose = agent ? `&agent=${encodeURIComponent(agent)}` : ''
  return follow<BrowserEvent>(`/api/browser?chat=${encodeURIComponent(chat)}${whose}`, signal, onSign, to)
}

export const watchDesktop = (signal: AbortSignal, onSign: () => void, to?: Connection) =>
  follow<DesktopEvent>('/api/desktop', signal, onSign, to)
export const sendDesktop = (device: string, input: DesktopInput, to?: Connection) => command('desktop-input', { ...input, device }, to)

async function* follow<T>(path: string, signal: AbortSignal, onSign: () => void, to?: Connection): AsyncGenerator<T> {
  const response = await call(path, undefined, signal, to)
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) throw new ApiError(t('The server is not Meldbot.'))
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const stop = () => void reader.cancel().catch(() => {})
  if (signal.aborted) {
    stop()
    return
  }
  signal.addEventListener('abort', stop, { once: true })
  // An event can be many megabytes, so pieces are joined only once the end of the line arrives.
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
    signal.removeEventListener('abort', stop)
    stop()
  }
}
