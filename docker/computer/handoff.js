import { randomUUID } from 'node:crypto'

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

export async function inspect(page) {
  try {
    const { body, widget } = await page.locator('body').evaluate(el => ({
      body: el.innerText.slice(0, 1501),
      widget: [...el.querySelectorAll('iframe[title]')].some(frame =>
        /captcha|security challenge/i.test(frame.title) && frame.offsetWidth > 100 && frame.offsetHeight > 40),
    }), undefined, { timeout: 1200 })
    return classify(body) ?? (widget && body.length < 1500 ? 'needs-user' : undefined)
  } catch {
    // A navigation may replace the document while we read it.
  }
}

const notes = {
  blocked: 'Access denied. Report the block and stop. Do not retry.',
  checking: 'Wait briefly, then read one new snapshot. Do not reload.',
  'needs-user': 'Ask the user to open the Browser panel, then call browser_request_takeover for manual verification. Do not solve or reload.',
}
export function advise(result, state) {
  if (state) result.content.unshift({ type: 'text', text: `Browser verification (${state}): ${notes[state]}` })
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
