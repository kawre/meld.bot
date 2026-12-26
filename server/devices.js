import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { ChatError } from '../core/ports.js'

const PREFIX = 'mdb_'
const PAIR_TTL = 10 * 60 * 1000
const MAX_PAIRS = 20
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'

const hash = (value) => createHash('sha256').update(value).digest('hex')
const equalHex = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
const cleanName = (label) => (typeof label === 'string' && /^[a-zA-Z0-9 .()-]{1,60}$/.test(label.trim()) ? label.trim() : 'Meldbot')

export function createDevices(store) {
  let records = (store.readDoc('devices') ?? []).filter((row) => !('blocked' in row) && !row.legacy && typeof row.digest === 'string')
  const streams = new Map()
  const pairs = new Map()

  function save(next) {
    store.writeDoc('devices', next)
    records = next
  }

  function prunePairs() {
    const now = Date.now()
    for (const [key, expiresAt] of pairs) {
      if (expiresAt <= now) pairs.delete(key)
    }
  }

  function authenticate(token) {
    if (typeof token !== 'string' || !token.startsWith(PREFIX)) return undefined
    const digest = hash(token)
    return records.find((row) => equalHex(row.digest, digest))?.id
  }

  function pair() {
    prunePairs()
    const code = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-')
    const expiresAt = Date.now() + PAIR_TTL
    pairs.set(hash(code), expiresAt)
    while (pairs.size > MAX_PAIRS) pairs.delete(pairs.keys().next().value)
    return { code, expiresAt }
  }

  function hasPair(code) {
    prunePairs()
    return typeof code === 'string' && code.trim() !== '' && pairs.has(hash(code.trim()))
  }

  function claimPair(code) {
    prunePairs()
    if (typeof code !== 'string' || code.trim() === '') return false
    const key = hash(code.trim())
    if (!pairs.has(key)) return false
    pairs.delete(key)
    return true
  }

  function enroll(label) {
    const token = PREFIX + randomBytes(32).toString('hex')
    const device = { id: randomUUID(), digest: hash(token), name: cleanName(label), lastLogin: Date.now() }
    save([device, ...records])
    return { id: device.id, token }
  }

  function touch(id, label) {
    const existing = records.find((row) => row.id === id)
    if (!existing) return
    const name = label ? cleanName(label) : existing.name
    const updated = { ...existing, name, lastLogin: Date.now() }
    save([updated, ...records.filter((row) => row.id !== id)])
  }

  function list(current) {
    return records.map(({ id, name, lastLogin }) => ({
      id, name, lastLogin, current: id === current,
      online: [...(streams.get(id) ?? [])].some((stream) => stream.events),
    }))
  }

  function revoke(current, id) {
    if (typeof id !== 'string' || current === id || !records.some((row) => row.id === id)) {
      throw new ChatError('invalid', 'Invalid data.')
    }
    save(records.filter((row) => row.id !== id))
    for (const stream of streams.get(id) ?? []) stream.controller.abort()
    streams.delete(id)
    return list(current)
  }

  async function connect(id, events, open) {
    const active = streams.get(id) ?? new Set()
    streams.set(id, active)
    const controller = new AbortController()
    const stream = { events, controller }
    active.add(stream)
    const leave = () => {
      active.delete(stream)
      if (!active.size && streams.get(id) === active) streams.delete(id)
    }
    try {
      const response = await open(controller.signal)
      const pipe = new TransformStream()
      void response.body.pipeTo(pipe.writable, { signal: controller.signal }).then(leave, leave)
      return new Response(pipe.readable, { headers: response.headers })
    } catch (error) {
      leave()
      throw error
    }
  }

  return { has: (id) => records.some((row) => row.id === id), authenticate, pair, hasPair, claimPair, enroll, touch, list, revoke, connect }
}
