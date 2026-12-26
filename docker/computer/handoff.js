import { randomUUID } from 'node:crypto'

export const takeover = {
  name: 'browser_request_takeover',
  description: 'Hands your browser over to the user for up to 45 seconds, so that they can pass a check that a person has to pass, such as "I am not a robot". Use it only for that, and first ask the user to open the Browser panel. They can only click, not type, so it does not work for passwords or codes. The answer says whether they gave the browser back; if they did, read a fresh snapshot, and if not, stop and ask them.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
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
