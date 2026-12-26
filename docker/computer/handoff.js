import { randomUUID } from 'node:crypto'
import { readPage } from './challenge.js'

export const takeover = {
  name: 'browser_request_takeover',
  description: 'Hands your browser over to the user for up to 45 seconds, so that they can pass a check that a person has to pass, such as "I am not a robot". Use it only for that, and first ask the user to open the Browser panel. They can only click, not type, so it does not work for passwords or codes. The answer says whether they gave the browser back; if they did, read a fresh snapshot, and if not, stop and ask them.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
}

// Only classify short interstitials. An article about CAPTCHAs is ordinary content.
export function classify(body) {
  const text = body.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim()
  if (text.length > 1500) return
  if (/^(?:403\s*)?(?:access denied|forbidden|you have been blocked|sorry, you have been blocked|odmowa dostepu)\b/i.test(text)) return 'blocked'
  if (/verify (?:that )?you(?: are|'re) (?:a )?human|i.m not a robot|potwierdz,? ze jestes cz.owiekiem|nie jestem robotem|complete the captcha/i.test(text)) return 'needs-user'
  if (/checking your browser|verifying you are human|sprawdzanie przegladarki/i.test(text)) return 'checking'
}

const challengeStates = { block: 'blocked', 'non-interactive': 'checking', interactive: 'needs-user' }

function challengeState(challenge) {
  if (!challenge || typeof challenge !== 'object') return
  return Object.hasOwn(challengeStates, challenge.kind) ? challengeStates[challenge.kind] : undefined
}

function readChallenge(value) {
  if (!value || typeof value !== 'object') return null
  const state = challengeState(value)
  if (!state || typeof value.vendor !== 'string' || typeof value.signal !== 'string') return null
  const { x, y } = Object(value.checkbox)
  return {
    vendor: value.vendor,
    kind: value.kind,
    signal: value.signal,
    checkbox: typeof x === 'number' && typeof y === 'number' && x >= 0 && y >= 0 ? { x, y } : null,
    puzzle: value.puzzle === true,
  }
}

export async function inspectPage(page, timeout = 1200) {
  try {
    const { challenge, body, widget, passed, document } = await page.evaluate(readPage, undefined, { timeout })
    const detected = readChallenge(challenge)
    const state = challengeState(detected) ??
      (passed ? undefined : classify(body) ?? (widget && body.length < 1500 ? 'needs-user' : undefined))
    return { detected, state, document }
  } catch {
    // A navigation may replace the document while we read it.
  }
}

export async function inspect(page) {
  return (await inspectPage(page))?.state
}

const notes = {
  cleared: 'The security check passed while Meldbot waited. Continue with this snapshot.',
  checking: 'The security check is still running. Do not reload or click it; read the page again after a moment.',
  blocked: "The site's bot protection refuses this browser. Do not reload or retry; report it to the user.",
  'needs-user': 'The site wants a security check. Take a screenshot and try to solve it yourself: pick its images, move its slider, or type the characters in its picture. Never type account data, a secret, or other text that the page asks for, and do not reload it or send it to a solver service. When it stays after 3 tries, a screenshot is refused, or you cannot see its picture, ask the user to open the Browser panel, then call browser_request_takeover. Do not solve or reload.',
  'after-takeover': 'The user took over this tab, and the security check is still here: the site refuses this browser, often because of its network address. Do not reload, retry, or call browser_request_takeover for it again unless the user asks. In one plain sentence, tell the user that the site blocks this browser.',
  'click-failed': 'The checkbox click did not pass the security check. Try to solve it from a screenshot: pick its images, move its slider, or type the characters in its picture. Never type account data, a secret, or other text that the page asks for, and do not reload it or send it to a solver service. When it stays after 3 tries, a screenshot is refused, or you cannot see its picture, ask the user to open the Browser panel, then call browser_request_takeover. Do not solve or reload.',
}
export function advise(result, state, noteKey) {
  if (!state) return result
  const note = notes[noteKey ?? state] ?? notes[state] ?? ''
  result.content.unshift({ type: 'text', text: `Browser verification (${state}): ${note}` })
  return result
}

export function createHandoffs() {
  const active = new Map()
  const key = ({ chat, agent }) => JSON.stringify([chat, agent])
  function start(place, page, screen, signal, duration = 45_000) {
    const id = key(place)
    if (!place.chat || !place.agent || !page || page.isClosed() || signal?.aborted || active.has(id)) return 'Unavailable'
    const token = randomUUID()
    return new Promise(resolve => {
      const cancel = () => finish('Expired')
      const timer = setTimeout(cancel, duration)
      function finish(reason) {
        clearTimeout(timer)
        signal?.removeEventListener('abort', cancel)
        page.off('close', cancel)
        active.delete(id)
        screen.control(undefined)
        resolve(reason)
      }
      page.once('close', cancel)
      signal?.addEventListener('abort', cancel, { once: true })
      active.set(id, { page, token, finish })
      screen.control(token)
    })
  }
  async function input(place, { token, action, x, y }) {
    const entry = active.get(key(place))
    if (!entry || entry.token !== token || entry.busy) return false
    if (action === 'resume') {
      entry.finish('Returned')
      return true
    }
    if (action !== 'click' || ![x, y].every(n => Number.isFinite(n) && n >= 0 && n < 1)) return false
    entry.busy = true
    try {
      const { width, height } = await entry.page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
      if (active.get(key(place)) !== entry) return false
      await entry.page.mouse.click(x * width, y * height)
      return true
    } catch {
      return false
    } finally {
      entry.busy = false
    }
  }
  return { start, input, held: place => active.has(key(place)) }
}
