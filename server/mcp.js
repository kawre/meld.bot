// A client of the Model Context Protocol over HTTP (https://modelcontextprotocol.io/specification/2025-06-18/basic/transports), and how to sign in to such a server.
import { createHash, randomBytes } from 'node:crypto'
import { ChatError } from '../core/ports.js'
import app from '../package.json' with { type: 'json' }

const PROTOCOL = '2025-06-18'
const PATIENCE = 20_000
const MAX_ANSWER = 5 * 1024 * 1024
/** How long the user has to agree. */
const MAX_WAIT = 30 * 60_000
/** Nothing listens here: the browser stops at this address, and the user copies it. It works from every device. */
export const RETURN = 'http://127.0.0.1:47600/meldbot'

const silent = (name) => new ChatError('network', `${name} is not responding. Check that it is running and that this server can reach its address.`)
const odd = (name) => new ChatError('network', `${name} gave an answer Meldbot does not understand. Check the address, or update both programs.`)

async function readText(response, name) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.length
    if (size > MAX_ANSWER) throw odd(name)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** One request with its whole answer. What was sent never appears in an error. */
async function request(name, url, { signal, patience = PATIENCE, ...options } = {}) {
  try {
    const response = await fetch(url, { redirect: 'error', ...options, signal: AbortSignal.any([AbortSignal.timeout(patience), ...(signal ? [signal] : [])]) })
    return { status: response.status, headers: response.headers, text: await readText(response, name) }
  } catch (error) {
    if (error instanceof ChatError) throw error
    throw silent(name)
  }
}
function parse(text, name) {
  try {
    const data = JSON.parse(text)
    if (typeof data === 'object' && data) return data
  } catch {}
  throw odd(name)
}

/** The answer to one message; a stream may carry notifications before it. */
function answerIn({ headers, text }, id, name) {
  if (!headers.get('content-type')?.startsWith('text/event-stream')) return parse(text, name)
  for (const event of text.split(/\r?\n\r?\n/)) {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n')
    if (!data) continue
    const message = parse(data, name)
    if (message.id === id) return message
  }
  throw odd(name)
}

/**
 * @param {object} options
 * @param {string} options.name for messages to the user
 * @param {string} options.url
 * @param {string} options.token
 */
export function createClient({ name, url, token }) {
  let session
  let opening
  let count = 0

  async function post(message, { signal, patience } = {}) {
    const answer = await request(name, url, {
      method: 'POST', signal, patience, body: JSON.stringify({ jsonrpc: '2.0', ...message }),
      headers: {
        authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream',
        ...(message.method !== 'initialize' && { 'mcp-protocol-version': session?.protocol ?? PROTOCOL }), ...(session?.id && { 'mcp-session-id': session.id }),
      },
    })
    if (answer.status === 401) throw new ChatError('setup', `The sign-in to ${name} has expired. Sign in again on the "Connections" page.`)
    if (answer.status === 403) throw new ChatError('forbidden', `${name} did not allow this. Sign in again and give more access.`)
    return answer
  }
  async function ask(method, params, options) {
    const active = session
    const id = ++count
    const answer = await post({ id, method, params }, options)
    if (answer.status === 404 && active?.id) return
    if (answer.status >= 500) throw silent(name)
    if (answer.status !== 200) throw odd(name)
    return { headers: answer.headers, ...answerIn(answer, id, name) }
  }
  async function open() {
    session = undefined
    const { result, headers } = await ask('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'Meldbot', version: app.version } })
    if (!result) throw odd(name)
    session = { id: headers.get('mcp-session-id') ?? undefined, protocol: result.protocolVersion ?? PROTOCOL }
    await post({ method: 'notifications/initialized' })
  }
  const ready = () => (opening ??= open().catch((error) => {
    opening = undefined
    throw error
  }))

  return {
    /** Sends a file to an address a tool has just given. The address is the permission, so the token stays out. */
    async upload(path, data, options) {
      const target = URL.canParse(path, url) ? new URL(path, url) : undefined
      if (target?.origin !== new URL(url).origin) throw odd(name)
      const { status } = await request(name, target, { ...options, method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: data })
      if (status >= 500) throw silent(name)
      if (status < 200 || status > 299) throw new Error(`${name} did not accept a file (${status}).`)
    },
    /** The data a tool returned. A refusal of the tool is an ordinary error, for the agent. */
    async call(tool, input, options) {
      await ready()
      const current = opening
      let answer = await ask('tools/call', { name: tool, arguments: input }, options)
      if (!answer) {
        if (opening === current) opening = undefined
        await ready()
        answer = await ask('tools/call', { name: tool, arguments: input }, options)
      }
      if (answer?.error) throw new Error(`${name}: ${answer.error.message ?? 'this could not be done.'}`)
      if (!answer?.result) throw odd(name)
      const { content = [], structuredContent, isError } = answer.result
      const text = content.find(({ type }) => type === 'text')?.text ?? ''
      let data = structuredContent
      try {
        data ??= JSON.parse(text)
      } catch {}
      if (isError || /Failure$|Error$/.test(data?._tag ?? '')) throw Object.assign(new Error(`${name}: ${data?.message ?? (text || 'this could not be done.')}`), { reason: data?.code })
      if (typeof data !== 'object' || !data) throw odd(name)
      return data
    },
  }
}

const hash = (text) => createHash('sha256').update(text).digest('base64url')
const secret = () => randomBytes(32).toString('base64url')

/** Signing in with OAuth, as the protocol describes it, with a registration made on the spot. @param {{name: string, path: string}} options */
export function createSignIn({ name, path, now = Date.now }) {
  const form = (body) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(body) })

  return {
    async begin(address) {
      const resource = new URL(path, address)
      const read = async (url) => {
        const { status, text } = await request(name, url, { headers: { accept: 'application/json' } })
        if (status !== 200) throw odd(name)
        return parse(text, name)
      }
      const about = await read(new URL(`/.well-known/oauth-protected-resource${path}`, address))
      const issuer = about.authorization_servers?.[0]
      // Everything stays at the address the user gave, so a wrong answer cannot send the sign-in somewhere else.
      const own = (url) => URL.canParse(url) && new URL(url).origin === resource.origin
      if (about.resource !== resource.href || !own(issuer)) throw odd(name)
      const server = await read(new URL('/.well-known/oauth-authorization-server', issuer))
      const { authorization_endpoint: page, token_endpoint: exchange, registration_endpoint: register, revocation_endpoint: revoke } = server
      if (server.issuer !== issuer || ![page, exchange, register, ...(revoke ? [revoke] : [])].every(own)) throw odd(name)

      const registered = await request(name, register, {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ client_name: 'Meldbot', redirect_uris: [RETURN], grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'none' }),
      })
      if (![200, 201].includes(registered.status)) throw odd(name)
      const { client_id: client } = parse(registered.text, name)
      if (typeof client !== 'string') throw odd(name)

      const verifier = secret()
      const state = secret()
      const url = new URL(page)
      const scope = about.scopes_supported?.join(' ')
      for (const [key, value] of Object.entries({
        response_type: 'code', client_id: client, redirect_uri: RETURN, state, resource: resource.href,
        code_challenge: hash(verifier), code_challenge_method: 'S256', ...(scope && { scope }),
      })) url.searchParams.set(key, value)
      return { url: url.href, pending: { client, verifier, state, issuer, exchange, revoke, resource: resource.href, until: now() + MAX_WAIT } }
    },
    async finish({ client, verifier, state, issuer, exchange, revoke, resource, until }, answer) {
      const given = URL.canParse(answer.trim()) ? new URL(answer.trim()) : undefined
      const query = given?.searchParams
      if (!given || `${given.origin}${given.pathname}` !== RETURN || !(query.get('code') || query.get('error'))) throw new ChatError('invalid', 'This is not the address from the end of signing in. Copy the whole address, which starts with http://127.0.0.1.')
      if (query.get('state') !== state || (query.has('iss') && query.get('iss') !== issuer) || now() > until) throw new ChatError('invalid', 'This address is from another sign-in. Start signing in again.')
      if (query.has('error')) throw new ChatError('invalid', 'Access was not given. Start signing in again.')
      const { status, text } = await request(name, exchange, form({ grant_type: 'authorization_code', code: query.get('code'), redirect_uri: RETURN, client_id: client, code_verifier: verifier, resource }))
      if (status >= 400 && status < 500) throw new ChatError('invalid', 'The address was not accepted, because it works only for a minute. Start signing in again.')
      if (status !== 200) throw odd(name)
      const { access_token: token, expires_in: seconds } = parse(text, name)
      if (typeof token !== 'string' || !token) throw odd(name)
      return { access: { token, client, revoke }, ...(seconds > 0 && { until: now() + seconds * 1000 }) }
    },
    async end({ token, client, revoke }) {
      if (revoke) await request(name, revoke, form({ token, client_id: client }))
    },
  }
}
