// The vault: private tokens, which agent may use which, and a log of every use.
// Who is asking comes from the Meldbot server; everything else is decided here, and a saved token never goes back to the user.
import { ChatError } from '../core/ports.js'
import { createMask } from '../core/secrets.js'
import { HEADER, LIMITS } from '../core/tokens.js'
import { readRequest, RESERVED } from './request.js'

const MAX_LOG = 500
const SHOWN = 100
const AGENT = /^[a-z][a-z0-9-]{0,40}$/

const invalid = (message) => new ChatError('invalid', message)
/** Tells the agent why it got nothing. The user does not see it, so it is not translated. */
const refuse = (text) => new ChatError('forbidden', text)
const same = (a, b) => a.toLowerCase() === b.toLowerCase()

/**
 * @typedef {{id: string, name: string, about: string, hosts: string[], header: string, agents: string[], reveal: boolean, value: string, at: number}} Token
 * @param {object} options
 * @param {{read(name: string): string | undefined, write(name: string, text: string): void}} options.storage encrypts what it keeps; `read` throws when it cannot open it
 * @param {ReturnType<import('./request.js').createSender>} options.send
 * @returns {import('../core/ports.js').TokenVault}
 */
export function createVault({ storage, send, newId = () => crypto.randomUUID(), now = Date.now }) {
  /** @type {{rev: number, tokens: Token[]} | undefined} */
  let data
  /** @type {import('../src/types.ts').TokenUse[]} */
  let log

  /** Tried again every time, because a system password store may be locked only for a while. */
  function open() {
    if (data) return true
    try {
      const saved = JSON.parse(storage.read('tokens') ?? '{"rev":0,"tokens":[]}')
      log = JSON.parse(storage.read('log') ?? '[]')
      data = saved
      return true
    } catch {
      return false
    }
  }
  function check() {
    if (!open()) throw new ChatError('missing', 'The saved tokens cannot be opened.')
  }
  /** Saving comes first, so that what works is always what is saved. */
  function keep(tokens) {
    const next = { rev: data.rev + 1, tokens }
    storage.write('tokens', JSON.stringify(next))
    data = next
  }
  function note(entry) {
    // The agent chose some of these words, and it may know a token it was once shown.
    const clean = createMask(data.tokens.map(({ value }) => value)).hide(entry)
    const next = [...log, { at: now(), ...clean }].slice(-MAX_LOG)
    storage.write('log', JSON.stringify(next))
    log = next
  }

  function show() {
    if (!open()) return { state: 'sealed', rev: 0, tokens: [], log: [] }
    return {
      state: 'on',
      rev: data.rev,
      tokens: data.tokens.map(({ id, name, about, hosts, header, agents, reveal, at }) => ({ id, name, about, hosts, header, agents, reveal, at })),
      log: log.slice(-SHOWN).reverse(),
    }
  }
  function current(rev) {
    check()
    if (rev !== data.rev) throw new ChatError('conflict', 'The tokens were changed on another device. Close this window and open it again to see the new version.')
  }

  /** Every attempt is in the log before anything happens; without a log entry nothing does. */
  function allow({ agent, asker, token: claimed }, kind, fits, host) {
    check()
    const name = String(claimed ?? '').trim().slice(0, LIMITS.name)
    const token = data.tokens.find((one) => same(one.name, name))
    const mine = token?.agents.includes(agent) ? token : undefined
    const problem = mine ? fits(mine) : 'You have no such token.'
    note({ agent, ...(asker && { asker }), token: token?.name ?? name, kind, ...(host && { host: host.slice(0, 200) }), allowed: !problem })
    if (problem) throw refuse(problem)
    return mine
  }

  return {
    show,
    save({ id, rev, value, ...raw }) {
      current(rev)
      const old = id === undefined ? undefined : data.tokens.find((one) => one.id === id)
      if (id !== undefined && !old) throw new ChatError('not-found', 'This token no longer exists.')
      const next = readToken(raw)
      const fresh = value ? readValue(value) : undefined
      if (data.tokens.some((one) => one !== old && same(one.name, next.name))) throw invalid(`There is already a token named "${next.name}".`)
      if (!old && !fresh) throw invalid('Paste the token.')
      if (!old && data.tokens.length >= LIMITS.tokens) throw new ChatError('limit', 'The vault is full. Delete a token first.')
      // Otherwise whoever gets into the app could send a saved token to themselves.
      const wider = old && (next.hosts.some((host) => !old.hosts.includes(host)) || next.header !== old.header || (next.reveal && !old.reveal))
      if (wider && !fresh) throw invalid('Paste the token again to change where it goes or who can read it.')
      const token = { ...next, id: old?.id ?? newId(), value: fresh ?? old.value, at: fresh ? now() : old.at }
      keep(old ? data.tokens.map((one) => (one === old ? token : one)) : [...data.tokens, token])
      return show()
    },
    remove({ id, rev }) {
      current(rev)
      keep(data.tokens.filter((one) => one.id !== id))
      return show()
    },
    /** Starts over when the key to the saved tokens is gone. */
    reset() {
      if (open()) throw invalid('Invalid data.')
      storage.write('tokens', JSON.stringify({ rev: 1, tokens: [] }))
      storage.write('log', '[]')
      return show()
    },

    held: ({ agent }) =>
      open() ? data.tokens.filter(({ agents }) => agents.includes(agent)).map(({ name, about, hosts, reveal }) => ({ name, about, hosts, reveal })) : [],
    async use(raw, signal) {
      const request = readRequest(raw)
      const { url } = request
      const token = allow(raw, 'request', ({ hosts, header }) => {
        if (url?.protocol !== 'https:' || url.username || url.password || !hosts.includes(url.host)) return `This token works only with addresses starting with ${hosts.map((host) => `https://${host}/`).join(' or ')}.`
        return request.headers[headerOf(header).name] !== undefined && 'Leave out the header with the token. The vault adds it.'
      }, url?.host)
      const { name, text } = headerOf(token.header)
      return send({ ...request, headers: { ...request.headers, [name]: text.replace('{token}', () => token.value) } }, token.value, signal)
    },
    reveal: (raw) => ({ value: allow(raw, 'reveal', ({ reveal }) => !reveal && 'The user does not let agents read this token. Use it with use_token.').value }),
  }
}

/** "Name: text with {token}" as its two parts. */
function headerOf(header) {
  const at = header.indexOf(':')
  return { name: header.slice(0, at).toLowerCase(), text: header.slice(at + 1).trim() }
}

function readValue(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  // A shorter one could not be told from ordinary words when hiding it.
  if (value.length < 8 || value.length > LIMITS.value || !/^[\x21-\x7e]+$/.test(value)) throw invalid('This does not look like a token. It has at least 8 characters and no spaces.')
  return value
}

/** An address the user typed or pasted; only the server's name counts. */
function readHost(raw) {
  const text = String(raw).trim()
  const url = URL.parse(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`)
  // A name ending with letters is not a bare IP address.
  if (url?.protocol !== 'https:' || url.username || url.password || !/^[a-z0-9.-]+\.(xn--[a-z0-9-]+|[a-z]{2,})$/.test(url.hostname)) {
    throw invalid('Enter addresses such as api.github.com.')
  }
  return url.host
}

function readToken({ name, about = '', hosts, header, agents, reveal }) {
  const fits = (value, max) => typeof value === 'string' && value.length <= max
  if (!fits(name, LIMITS.name) || !name.trim() || !fits(about, LIMITS.about)) throw invalid('Enter the name of the token.')
  if (!Array.isArray(hosts) || hosts.length === 0 || hosts.length > LIMITS.hosts) throw invalid('Enter addresses such as api.github.com.')
  if (!Array.isArray(agents) || agents.length > LIMITS.agents || !agents.every((agent) => AGENT.test(agent))) throw invalid('Invalid data.')
  const way = typeof header === 'string' && header.trim() ? header.trim() : HEADER
  if (!/^[a-z0-9-]{1,60}: *[\x20-\x7e]{0,200}$/i.test(way) || way.split('{token}').length !== 2 || RESERVED.test(headerOf(way).name)) {
    throw invalid('Enter the header as Name: {token}.')
  }
  const line = (text) => text.replace(/\s+/g, ' ').trim()
  return { name: line(name), about: line(about), hosts: [...new Set(hosts.map(readHost))], header: way, agents: [...new Set(agents)], reveal: reveal === true }
}
