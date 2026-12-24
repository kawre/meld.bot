const HOST = 'https://logos.composio.dev/api/'
const APP = /^[a-z0-9][a-z0-9_-]{0,60}$/
const TYPES = ['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp']
const PLACEHOLDER = 'composio-fallback-grid'
const MAX_LOGO = 100 * 1024
const MAX_KEPT = 300
const PATIENCE = 4000
const KEEP = 24 * 60 * 60 * 1000
const KEEP_MISSING = 10 * 60 * 1000

export function createLogos({ fetch: send = fetch, patience = PATIENCE, now = Date.now } = {}) {
  const kept = new Map()

  async function load(id) {
    const response = await send(HOST + id, {
      redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(patience),
      headers: { accept: TYPES.join(','), 'user-agent': 'Meldbot' },
    })
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!response.ok || !TYPES.includes(type) || Number(response.headers.get('content-length')) > MAX_LOGO) {
      void response.body?.cancel().catch(() => {})
      return ''
    }
    const chunks = []
    let size = 0
    for await (const chunk of response.body ?? []) {
      size += chunk.length
      if (size > MAX_LOGO) return ''
      chunks.push(chunk)
    }
    const data = Buffer.concat(chunks)
    return size === 0 || data.includes(PLACEHOLDER) ? '' : `data:${type};base64,${data.toString('base64')}`
  }

  return async function logo(id) {
    if (!APP.test(id ?? '')) return ''
    const old = kept.get(id)
    if (old && old.until > now()) return old.logo
    const entry = { until: now() + KEEP, logo: load(id).catch(() => '').then((found) => {
      if (!found) entry.until = now() + KEEP_MISSING
      return found
    }) }
    kept.delete(id)
    kept.set(id, entry)
    if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value)
    return entry.logo
  }
}
