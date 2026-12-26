// Connections to other programs with coding agents: where each one is, who may use it, and the sealed access to it.
import { LIMITS } from '../core/adapters.js'
import { ChatError } from '../core/ports.js'
import { createT3Code } from './t3code.js'

const DOC = 'adapters'
const MAX = 20
const AGENT = /^[\w-]{1,64}$/
const LOCAL = ['localhost', '127.0.0.1', '[::1]']

/**
 * @param {object} options
 * @param {import('../core/ports.js').Store} options.store
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {import('../core/ports.js').AdapterKind[]} [options.kinds]
 */
export function openAdapters({ store, vault, kinds = [createT3Code()], now = Date.now, newId = () => crypto.randomUUID() }) {
  let list = store.readDoc(DOC) ?? []
  /** Sign-ins the user has not finished. */
  const pending = new Map()
  const workers = new Map()

  const missing = () => new ChatError('not-found', 'This adapter no longer exists.')
  const get = (id) => list.find((one) => one.id === id) ?? fail()
  const fail = () => {
    throw missing()
  }
  const kindOf = ({ kind }) => kinds.find(({ id }) => id === kind) ?? fail()
  function put(next) {
    list = list.some(({ id }) => id === next.id) ? list.map((one) => (one.id === next.id ? next : one)) : [...list, next]
    store.writeDoc(DOC, list)
  }
  function accessOf({ secret }) {
    try {
      return secret && vault?.kind === secret.kind ? JSON.parse(vault.open(secret.text)) : undefined
    } catch {
      // Sealed under another account: the user will sign in again.
      return undefined
    }
  }
  const stateOf = (one) => (!one.secret ? 'new' : one.expired || one.until <= now() || !accessOf(one) ? 'expired' : 'on')
  const describe = ({ id, name, kind, asks }) => ({ id, name, kind: kinds.find((one) => one.id === kind)?.name ?? kind, asks, ...(kinds.find((one) => one.id === kind)?.files && { files: true }) })
  const forget = (id) => {
    workers.delete(id)
    pending.delete(id)
  }

  function show() {
    return {
      kinds: kinds.map(({ id, name, about, example }) => ({ id, name, about, example })),
      adapters: list.map((one) => ({ id: one.id, kind: one.kind, name: one.name, address: one.address, agents: one.agents, asks: one.asks, state: stateOf(one), ...(one.until && { until: one.until }) })),
    }
  }
  function readAddress(raw, { name }) {
    const text = String(raw ?? '').trim().slice(0, LIMITS.address)
    const full = /^[a-z]+:\/\//i.test(text) ? text : `https://${text}`
    const url = text && URL.canParse(full) ? new URL(full) : undefined
    if (!url || url.username || url.password || !(url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL.includes(url.hostname)))) {
      throw new ChatError('invalid', `Enter the address of ${name}, which starts with https://.`)
    }
    return url.origin
  }
  const readName = (raw, spare) => String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.name) || spare
  /** The other side takes the access back too. When it is not there, the access ends by itself. */
  async function giveBack(one) {
    const access = accessOf(one)
    if (access) await kindOf(one).end?.(access).catch(() => {})
  }

  return {
    show,
    /** Adds an adapter or changes one. Another address needs signing in again. */
    async save({ id, kind, name, address, agent, on, asks }) {
      if (id === undefined) {
        const found = kinds.find((one) => one.id === kind)
        if (!found) throw new ChatError('invalid', 'Invalid data.')
        if (list.length >= MAX) throw new ChatError('limit', 'There are too many adapters. Remove one first.')
        put({ id: newId(), kind, name: readName(name, found.name), address: readAddress(address, found), agents: [], asks: true })
        return show()
      }
      let one = get(id)
      if (name !== undefined) one = { ...one, name: readName(name, one.name) }
      if (typeof asks === 'boolean') one = { ...one, asks }
      if (agent !== undefined) {
        if (!AGENT.test(agent)) throw new ChatError('invalid', 'Invalid data.')
        one = { ...one, agents: [...one.agents.filter((other) => other !== agent), ...(on ? [agent] : [])] }
      }
      const next = address === undefined ? one.address : readAddress(address, kindOf(one))
      const moved = next !== one.address
      const { secret: _, until: __, expired: ___, ...bare } = one
      put(moved ? { ...bare, address: next } : one)
      if (moved) {
        forget(id)
        void giveBack(one)
      }
      return show()
    },
    async remove({ id }) {
      const one = get(id)
      list = list.filter((other) => other !== one)
      store.writeDoc(DOC, list)
      forget(id)
      void giveBack(one)
      return show()
    },
    async signIn({ id }) {
      if (!vault) throw new ChatError('invalid', 'This server has no safe place for the sign-in.')
      const one = get(id)
      const { url, pending: rest } = await kindOf(one).begin(one.address)
      pending.set(id, { ...rest, address: one.address })
      return { url }
    },
    async finish({ id, answer }) {
      const one = get(id)
      const waiting = pending.get(id)
      if (!waiting || waiting.address !== one.address || typeof answer !== 'string') throw new ChatError('invalid', 'This address is from another sign-in. Start signing in again.')
      const { access, until } = await kindOf(one).finish(waiting, answer.slice(0, 4000))
      const { until: _, expired: __, ...current } = get(id)
      if (current.address !== waiting.address) throw missing()
      forget(id)
      put({ ...current, secret: { kind: vault.kind, text: vault.seal(JSON.stringify(access)) }, ...(until && { until }) })
      void giveBack(one)
      return show()
    },

    held: (agent) => list.filter((one) => one.secret && one.agents.includes(agent)).map(describe),
    find(id) {
      const one = list.find((other) => other.id === id)
      return one && { ...describe(one), kindId: one.kind }
    },
    worker(id) {
      const one = get(id)
      const known = workers.get(id)
      if (known) return known
      const access = stateOf(one) === 'on' ? accessOf(one) : undefined
      if (!access) throw new ChatError('setup', `The sign-in to ${one.name} has expired. Sign in again on the "Connections" page.`)
      const worker = Object.fromEntries(Object.entries(kindOf(one).open(one.address, access)).map(([name, work]) => [name, async (...given) => {
        try {
          return await work(...given)
        } catch (error) {
          if (error?.code === 'setup' && workers.get(id) === worker) {
            workers.delete(id)
            put({ ...get(id), expired: true })
          }
          throw error
        }
      }]))
      workers.set(id, worker)
      return worker
    },
  }
}
