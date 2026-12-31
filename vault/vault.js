// The vault: private tokens, which agent may use which, and a log of every use.
// Who is asking comes from the Meldbot server; everything else is decided here, and a saved token never goes back to the user.
import { ChatError } from '../core/ports.js'
import { createMask } from '../core/secrets.js'
import { headerOf, isPassword, LIMITS, readToken } from '../core/tokens.js'
import { readRequest } from './request.js'

const MAX_LOG = 500
const SHOWN = 100

const invalid = (message) => new ChatError('invalid', message)
/** Tells the agent why it got nothing. The user does not see it, so it is not translated. */
const refuse = (text) => new ChatError('forbidden', text)
const same = (a, b) => a.toLowerCase() === b.toLowerCase()

/**
 * @typedef {{id: string, kind?: 'password', name: string, about: string, hosts: string[], header: string, agents: string[], reveal: boolean, value: string, at: number}} Token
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
      tokens: data.tokens.map(({ id, kind, name, about, hosts, header, agents, reveal, at }) => ({ id, ...(kind && { kind }), name, about, hosts, header, agents, reveal, at })),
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
      const fresh = value ? (isPassword(next) ? readPassword : readValue)(value) : undefined
      if (data.tokens.some((one) => one !== old && same(one.name, next.name))) throw invalid(`There is already a token named "${next.name}".`)
      if (!old && !fresh) throw invalid(isPassword(next) ? 'Enter the password.' : 'Paste the token.')
      if (!old && data.tokens.length >= LIMITS.tokens) throw new ChatError('limit', 'The vault is full. Delete a token first.')
      // Otherwise whoever gets into the app could send a saved token to themselves.
      const wider = old && (isPassword(next) !== isPassword(old) || next.hosts.some((host) => !old.hosts.includes(host)) || next.header !== old.header || (next.reveal && !old.reveal))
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
      open() ? data.tokens.filter(({ agents }) => agents.includes(agent)).map(({ kind, name, about, hosts, reveal }) => ({ ...(kind && { kind }), name, about, hosts, reveal })) : [],
    async use(raw, signal) {
      const request = readRequest(raw)
      const { url } = request
      const token = allow(raw, 'request', ({ kind, hosts, header }) => {
        if (isPassword({ kind })) return 'This is a password to files. Use it with open_locked_file.'
        if (url?.protocol !== 'https:' || url.username || url.password || !hosts.includes(url.host)) return `This token works only with addresses starting with ${hosts.map((host) => `https://${host}/`).join(' or ')}.`
        return request.headers[headerOf(header).name] !== undefined && 'Leave out the header with the token. The vault adds it.'
      }, url?.host)
      const { name, text } = headerOf(token.header)
      return send({ ...request, headers: { ...request.headers, [name]: text.replace('{token}', () => token.value) } }, token.value, signal)
    },
    reveal: (raw) => ({ value: allow(raw, 'reveal', ({ reveal }) => !reveal && 'The user does not let agents read this token. Use it with use_token.').value }),
    unlock: (raw) => ({ value: allow(raw, 'unlock', (one) => !isPassword(one) && 'This is not a password to files. Use it with use_token.', String(raw.file ?? '')).value }),
  }
}

function readPassword(raw) {
  const value = typeof raw === 'string' ? raw.trim().normalize('NFC') : ''
  if (!value || value.length > LIMITS.password || !value.isWellFormed() || /\p{Cc}/u.test(value)) throw invalid('This does not look like a password. It is one line of at most 500 characters.')
  return value
}

function readValue(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  // A shorter one could not be told from ordinary words when hiding it.
  if (value.length < 8 || value.length > LIMITS.value || !/^[\x21-\x7e]+$/.test(value)) throw invalid('This does not look like a token. It has at least 8 characters and no spaces.')
  return value
}
