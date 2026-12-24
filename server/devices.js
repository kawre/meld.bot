import { createHash, randomUUID } from 'node:crypto'
import { ChatError } from '../core/ports.js'

export function createDevices(store) {
  let records = store.readDoc('devices') ?? []
  const streams = new Map()

  function save(next) {
    store.writeDoc('devices', next)
    records = next
  }

  function identify(headers, login) {
    const key = headers.get('x-meldbot-device')
    if (key && !/^[a-f0-9-]{32,64}$/.test(key)) throw new ChatError('invalid', 'Invalid data.')
    const agent = headers.get('user-agent')
    if (!key && (!agent || agent === 'node')) return
    const digest = createHash('sha256').update(key || 'legacy:' + agent).digest('hex')
    let device = records.find(row => row.digest === digest)
    if (!key && !login && !device) return
    if (device?.blocked) throw new ChatError('blocked', 'This device is blocked on this server.')
    if (!device || login) {
      const label = headers.get('x-meldbot-client')
      const name = /^[a-zA-Z0-9 .()-]{1,60}$/.test(label ?? '') ? label : 'Meldbot'
      device = { id: device?.id ?? randomUUID(), digest, name, legacy: !key, lastLogin: Date.now(), blocked: false }
      save([device, ...records.filter(row => row.digest !== digest)])
    }
    return device.id
  }

  function list(current) {
    return records.map(({ id, name, lastLogin, blocked, legacy }) => ({
      id, name, lastLogin, blocked, legacy, current: id === current,
      online: [...(streams.get(id) ?? [])].some(stream => stream.events),
    }))
  }

  function change(current, { id, blocked }) {
    const caller = records.find(row => row.id === current)
    if (!caller || caller.blocked || caller.legacy || current === id || typeof blocked !== 'boolean' || !records.some(row => row.id === id)) {
      throw new ChatError('invalid', 'Invalid data.')
    }
    save(records.map(row => row.id === id ? { ...row, blocked } : row))
    if (blocked) {
      for (const stream of streams.get(id) ?? []) stream.controller.abort()
      streams.delete(id)
    }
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

  return { identify, list, change, connect }
}
