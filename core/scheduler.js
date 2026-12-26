import { ChatError } from './ports.js'
import { isZone, nextAt, readTiming } from './schedule.js'

export const LATE = 3 * 60 * 60_000
const TICK = 30_000
const DOC = 'schedules'
const PLACE = 'zone'
const invalid = () => new ChatError('invalid', 'Invalid data.')
const keyOf = ({ kind, id }) => `${kind}:${id}`

export function createScheduler({ store, jobs, now = Date.now, tick = TICK }) {
  const jobOf = (kind) => (Object.hasOwn(jobs, kind ?? '') ? jobs[kind] : undefined)
  let all = new Map((store.readDoc(DOC) ?? []).filter(({ kind, id }) => jobOf(kind)?.has(id)).map((one) => [keyOf(one), one]))
  let zone = store.readDoc(PLACE)
  let onChange = () => {}
  let onFired = () => {}
  let timer
  let closed = false

  function write(change) {
    const next = new Map(all)
    change(next)
    store.writeDoc(DOC, [...next.values()])
    all = next
    onChange()
  }
  const put = (schedule) => write((next) => next.set(keyOf(schedule), schedule))

  function fire(schedule) {
    const at = now()
    const missed = at - schedule.next > LATE
    const moved = { ...schedule, next: nextAt(schedule, at), last: { at: missed ? schedule.next : at, state: missed ? 'missed' : 'started' } }
    put(moved)
    if (missed) return
    try {
      onFired(schedule, { run: jobOf(schedule.kind).run(schedule) })
    } catch (error) {
      if (!(error instanceof ChatError)) console.error(error)
      const reason = error instanceof ChatError ? error.message : 'Application error. Try again.'
      onFired(schedule, { error: reason })
      put({ ...moved, last: { at, state: 'failed', error: reason } })
    }
  }
  function check() {
    clearTimeout(timer)
    if (closed) return
    for (const schedule of all.values()) {
      if (!schedule.on || schedule.next > now()) continue
      try {
        fire(schedule)
      } catch (error) {
        console.error(error)
      }
    }
    plan()
  }
  function plan(least = 50) {
    clearTimeout(timer)
    const soonest = Math.min(...[...all.values()].filter(({ on }) => on).map(({ next }) => next))
    if (closed || soonest === Infinity) return
    timer = setTimeout(check, Math.max(least, Math.min(tick, soonest - now())))
    timer.unref?.()
  }
  plan()

  return {
    set onChange(listener) {
      onChange = listener
    },
    set onFired(listener) {
      onFired = listener
    },
    get list() {
      return [...all.values()]
    },
    find: ({ kind, id }) => all.get(keyOf({ kind, id })),
    get zone() {
      return zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    },
    locate(place) {
      if (place === zone || !isZone(place)) return
      store.writeDoc(PLACE, place)
      zone = place
    },
    save({ kind, id, on, input = '', ...timing }, by = 'user', chat = undefined) {
      const job = jobOf(kind)
      if (!job || typeof id !== 'string' || typeof on !== 'boolean') throw invalid()
      job.check(id, input)
      const known = all.get(keyOf({ kind, id }))
      const when = readTiming(timing)
      const place = chat ?? known?.chat
      put({ kind, id, by, ...(place && { chat: place }), on, ...when, input: input.trim(), next: on ? nextAt(when, now()) : null, ...(known?.last && { last: known.last }) })
      plan()
    },
    remove({ kind, id }) {
      if (!all.has(keyOf({ kind, id }))) return
      write((next) => next.delete(keyOf({ kind, id })))
      plan()
    },
    check,
    close() {
      closed = true
      clearTimeout(timer)
    },
  }
}
