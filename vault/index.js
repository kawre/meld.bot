// The vault as a service in its own container. Only the Meldbot server knows the secret to talk to it.
import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { ChatError } from '../core/ports.js'
import { createFilter } from '../server/addresses.js'
import { createSender } from './request.js'
import { createSeal, openStorage } from './storage.js'
import { createVault } from './vault.js'

const MAX_BODY = 8 * 1024 * 1024
const CALLS = ['show', 'save', 'remove', 'reset', 'held', 'use', 'reveal']

const hash = (text) => createHash('sha256').update(text).digest()

/** @param {{vault: import('../core/ports.js').TokenVault, access: string}} options `access` is the secret shared with the Meldbot server */
export function createService({ vault, access }) {
  const expected = hash(`Bearer ${access}`)

  async function handle(req, res) {
    const answer = (status, data) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data))
    if (req.method === 'GET' && req.url === '/health') return answer(200, {})
    if (!timingSafeEqual(hash(req.headers.authorization ?? ''), expected)) return answer(401, { code: 'forbidden', error: 'Access denied.' })
    const name = req.url.slice(1)
    if (req.method !== 'POST' || !CALLS.includes(name)) return answer(404, { code: 'not-found', error: 'There is no such address.' })
    const gone = new AbortController()
    res.on('close', () => gone.abort())
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY) return req.destroy()
      chunks.push(chunk)
    }
    try {
      answer(200, await vault[name](Object(JSON.parse(Buffer.concat(chunks).toString())), gone.signal))
    } catch (error) {
      if (error instanceof ChatError) return answer(400, { code: error.code, error: error.message })
      // Only its kind: the message of e.g. a JSON error quotes the data, and there may be a token in it.
      console.error(`${name}: ${error.code ?? error.name}`)
      answer(500, { code: 'missing', error: 'The vault could not do this. Try again in a moment.' })
    }
  }
  return createServer((req, res) => void handle(req, res).catch(() => res.destroy()))
}

if (import.meta.main) {
  const { MELDBOT_VAULT_ACCESS: access = '', MELDBOT_VAULT_KEY: key = '', MELDBOT_VAULT_DATA: folder = '/vault', BLOCK = '', HOST = '0.0.0.0', PORT = 8932 } = process.env
  if (access.length < 32 || key.length < 32) {
    console.error('Set MELDBOT_VAULT_ACCESS and MELDBOT_VAULT_KEY (at least 32 characters each). docker/install.sh does it by itself.')
    process.exit(1)
  }
  const storage = openStorage({ folder, ...createSeal(key) })
  const send = createSender({ allow: createFilter(BLOCK.split(/[\s,]+/).filter(Boolean)) })
  createService({ vault: createVault({ storage, send }), access }).listen(Number(PORT), HOST)
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit())
}
