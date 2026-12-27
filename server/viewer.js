// A live view of the browser on the agents' computer. An agent may do anything there, so nothing that comes from it is trusted.
import { ChatError } from '../core/ports.js'

const MAX_LINE = 8_000_000
const MAX_SCREENS = 50
const MAX_STEPS = 30
const PATIENCE = 10_000
const STATES = new Set(['working', 'done', 'failed'])

const text = (value) => (typeof value === 'string' ? value.slice(0, 300) : '')
const list = (value, max) => (Array.isArray(value) ? value.slice(0, max) : [])
/** Only a JPEG gets through; null means there is no open tab. */
const isPicture = (value) => value === null || (typeof value === 'string' && value.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(value))

/** @returns {import('../src/types.ts').BrowserEvent} */
function read(line) {
  const { agent, screens, image } = Object(JSON.parse(line))
  return {
    agent: text(agent) || null,
    screens: list(screens, MAX_SCREENS).map((screen) => ({
      agent: text(screen?.agent),
      title: text(screen?.title),
      url: text(screen?.url),
      ...(['checking', 'needs-user', 'blocked'].includes(screen?.challenge) && { challenge: screen.challenge }),
      ...(typeof screen?.control === 'string' && /^[a-f0-9-]{36}$/.test(screen.control) && { control: screen.control }),
      steps: list(screen?.steps, MAX_STEPS).map((step) => ({
        id: Number(step?.id) || 0,
        tool: text(step?.tool),
        detail: text(step?.detail),
        state: STATES.has(step?.state) ? step.state : 'done',
      })),
    })),
    ...(isPicture(image) && { image }),
  }
}

const readPicture = (line) => {
  const { image, holder } = Object(JSON.parse(line))
  return { holder: typeof holder === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(holder) ? holder : null, ...(image && isPicture(image) && { image }) }
}

/**
 * @param {object} options
 * @param {string} options.address the tools of the agents' computer
 * @param {typeof fetch} [options.fetch]
 */
export function createViewer({ address, fetch = globalThis.fetch }) {
  /**
   * Resolves once connected; then yields changes until `signal` or the computer ends it.
   * @param {{ chat: string, agent?: string }} place
   * @param {AbortSignal} signal
   */
  async function view({ chat, agent }, signal) {
    const url = new URL('/watch', address)
    url.searchParams.set('chat', chat)
    if (agent) url.searchParams.set('agent', agent)
    return lines(await open(url, signal), read)
  }
  async function open(url, signal) {
    const late = new AbortController()
    const timer = setTimeout(() => late.abort(), PATIENCE)
    let response
    try {
      // A redirect could lead the server to addresses the agents cannot reach themselves.
      response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, late.signal]) })
    } catch {
      // Reported below, together with a computer that answers with an error.
    } finally {
      clearTimeout(timer)
    }
    if (!response?.ok || !response.body) {
      void response?.body?.cancel().catch(() => {})
      if (response?.status === 403 && url.pathname === '/desktop') throw outdated()
      throw new ChatError('network', "The agents' computer is not responding. Try again in a moment.")
    }
    return response.body
  }
  view.control = async ({ chat, agent, token, action, x, y }) => {
    const url = new URL('/control', address)
    if (text(chat) && text(agent) && typeof token === 'string' && /^[a-f0-9-]{36}$/.test(token) &&
      (action === 'resume' || (action === 'click' && [x, y].every(n => Number.isFinite(n) && n >= 0 && n < 1)))) {
      url.search = new URLSearchParams({ chat, agent, action, ...(action === 'click' && { x, y }) })
      const response = await fetch(url, {
        method: 'POST', headers: { 'x-handoff': token }, signal: AbortSignal.timeout(PATIENCE), redirect: 'error',
      }).catch(() => null)
      await response?.body?.cancel().catch(() => {})
      if (response?.ok) return
    }
    throw new ChatError('invalid', 'Browser control is unavailable.')
  }
  view.desktop = async (_place, signal) => lines(await open(new URL('/desktop', address), signal), readPicture)
  view.input = async (input) => {
    const response = await fetch(new URL('/desktop', address), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input),
      signal: AbortSignal.timeout(PATIENCE), redirect: 'error',
    }).catch(() => null)
    await response?.body?.cancel().catch(() => {})
    if (response?.ok) return
    if (response?.status === 403) throw outdated()
    if (response?.status === 409) throw new ChatError('conflict', 'You are not controlling the computer now.')
    if (response?.status === 400 || response?.status === 413) throw new ChatError('invalid', 'Invalid data.')
    throw new ChatError('network', "The agents' computer is not responding. Try again in a moment.")
  }
  return view
}

const outdated = () => new ChatError('missing', "The agents' computer is older than Meldbot and cannot show its screen yet. Update the whole server.")

async function* lines(body, read) {
  const decoder = new TextDecoder()
  let pieces = []
  let size = 0
  for await (const chunk of body) {
    const [first, ...more] = decoder.decode(chunk, { stream: true }).split('\n')
    pieces.push(first)
    size += first.length
    if (size > MAX_LINE) throw new Error("Too much data from the agents' computer")
    for (const next of more) {
      const line = pieces.join('')
      pieces = [next]
      size = next.length
      if (size > MAX_LINE) throw new Error("Too much data from the agents' computer")
      if (line) yield read(line)
    }
  }
}
