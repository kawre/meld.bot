// One HTTPS request with a token. It goes only to a public address, never follows a redirect, and the token is hidden in the answer.
import { request as httpsRequest } from 'node:https'
import { ChatError } from '../core/ports.js'
import { createMask } from '../core/secrets.js'
import { METHODS } from '../core/tokens.js'

const PATIENCE = 30_000
const MAX_BODY = 1024 * 1024
const MAX_ANSWER = 2 * 1024 * 1024
/** One answer fits in what the programs pass on to the model. */
const MAX_TEXT = 30_000

/** Headers that change how the request travels. With `range` the token could come back in pieces too short to recognize. */
export const RESERVED = /^(host|connection|content-length|transfer-encoding|te|trailer|upgrade|expect|accept-encoding|range|if-range|keep-alive|proxy-.*)$/
/** What of the answer's headers helps an agent. */
const TELLING = ['content-type', 'location', 'link', 'etag', 'retry-after', 'x-ratelimit-remaining', 'x-ratelimit-reset']

const refuse = (text) => new ChatError('forbidden', text)

/** Checks what an agent asks for. Whether the address is allowed depends on the token. */
export function readRequest({ url, method = 'GET', headers = {}, body }) {
  const given = Object.entries(Object(headers)).map(([name, value]) => [name.toLowerCase(), value])
  const fits = ([name, value]) => /^[a-z0-9-]{1,60}$/.test(name) && typeof value === 'string' && /^[\x20-\x7e]{0,2000}$/.test(value)
  if (!METHODS.includes(method)) throw refuse(`The method must be one of: ${METHODS.join(', ')}.`)
  if (given.length > 30 || !given.every(fits)) throw refuse('The headers must be plain texts.')
  const reserved = given.find(([name]) => RESERVED.test(name))
  if (reserved) throw refuse(`The header ${reserved[0]} cannot be set.`)
  if (body !== undefined && (typeof body !== 'string' || Buffer.byteLength(body) > MAX_BODY)) throw refuse('The body must be a text of at most 1 MB.')
  if (body !== undefined && ['GET', 'HEAD'].includes(method)) throw refuse(`A ${method} request has no body.`)
  return { url: URL.parse(String(url ?? '')), method, headers: Object.fromEntries(given), body }
}

/**
 * @param {object} options
 * @param {(host: string, port: number) => Promise<string>} options.allow resolves a name once, refuses private addresses and returns the one to connect to
 * @param {typeof httpsRequest} [options.request]
 */
export function createSender({ allow, request = httpsRequest, patience = PATIENCE }) {
  /** @param {ReturnType<typeof readRequest>} what headers already with the token */
  return async function send({ url, method, headers, body }, token, signal) {
    const { hide } = createMask([token])
    const port = Number(url.port || 443)
    const stop = AbortSignal.any([AbortSignal.timeout(patience), ...(signal ? [signal] : [])])
    const address = await allow(url.hostname, port).catch((error) => {
      throw refuse(/not allowed$/.test(error.message) ? 'This address is not on the public internet, so the token was not sent.' : `There is no server at ${url.hostname}.`)
    })
    const data = body === undefined ? undefined : Buffer.from(body)
    let answer
    try {
      answer = await new Promise((resolve, reject) => {
        // The connection goes to the address checked above, while the certificate must still belong to the name.
        request({
          host: address, servername: url.hostname, port, method, path: url.pathname + url.search, agent: false, signal: stop,
          headers: {
            accept: '*/*', 'user-agent': 'Meldbot', ...(data && { 'content-type': 'application/json' }), ...headers,
            host: url.host, 'accept-encoding': 'identity', ...(data && { 'content-length': data.length }),
          },
        }, resolve).on('error', reject).end(data)
      })
      const encoding = answer.headers['content-encoding'] ?? 'identity'
      if (encoding !== 'identity') throw refuse('The answer is compressed, so it could not be checked for the token and is not shown.')
      const chunks = []
      let size = 0
      for await (const chunk of answer) {
        chunks.push(chunk)
        size += chunk.length
        // The text shown is much shorter, so where this cuts does not matter.
        if (size > MAX_ANSWER) break
      }
      const told = TELLING.filter((name) => answer.headers[name] !== undefined).map((name) => [name, hide(String(answer.headers[name]))])
      return { status: answer.statusCode, headers: Object.fromEntries(told), text: read(Buffer.concat(chunks), hide) }
    } catch (error) {
      if (error instanceof ChatError) throw error
      // The reason could quote what was sent.
      throw refuse(stop.aborted ? `${url.hostname} did not answer in time.` : `Could not connect to ${url.hostname}.`)
    } finally {
      answer?.destroy()
    }
  }
}

function read(data, hide) {
  const text = data.toString('utf8')
  // Another encoding could hide the token from us.
  if (text.includes('\0') || text.slice(0, MAX_TEXT).includes('\ufffd')) return `[Not a text, ${data.length} bytes. It is not shown.]`
  const clean = hide(text)
  return clean.length > MAX_TEXT ? `${clean.slice(0, MAX_TEXT)}\n[Cut here. Ask for less, e.g. a single page of results.]` : clean
}
