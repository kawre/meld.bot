import { ChatError } from './ports.js'

export const EVERY = ['hour', 'day']
export const HOURS = [1, 2, 3, 4, 6, 8, 12]
export const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7]
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const invalid = (message = 'Invalid data.') => new ChatError('invalid', message)

export function isZone(zone) {
  if (typeof zone !== 'string' || !zone || zone.length > 64) return false
  try {
    return Boolean(clockOf(zone))
  } catch {
    return false
  }
}

const clocks = new Map()
function clockOf(zone) {
  if (!clocks.has(zone)) {
    clocks.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }))
  }
  return clocks.get(zone)
}
function wallOf(at, zone) {
  const { year, month, day, hour, minute } = Object.fromEntries(clockOf(zone).formatToParts(at).map(({ type, value }) => [type, Number(value)]))
  return Date.UTC(year, month - 1, day, hour, minute)
}
const dayOf = (wall) => new Date(wall).getUTCDay() || 7
function fromWall(wall, zone) {
  const first = wall - (wallOf(wall, zone) - wall)
  const gap = wall - wallOf(first, zone)
  return first + gap
}

export function nextAt({ every, hours = 1, time, days, zone }, after) {
  const [hour, minute] = time.split(':').map(Number)
  const from = Math.floor(after / MINUTE) * MINUTE
  const wall = wallOf(from, zone)
  if (every === 'hour' && hours === 1) {
    let at = from + ((minute - new Date(wall).getUTCMinutes() + 60) % 60) * MINUTE
    if (at <= after) at += HOUR
    while (!days.includes(dayOf(wallOf(at, zone)))) at += HOUR
    return at
  }
  const midnight = Math.floor(wall / (24 * HOUR)) * 24 * HOUR
  for (let ahead = 0; ; ahead++) {
    const day = midnight + ahead * 24 * HOUR
    if (!days.includes(dayOf(day))) continue
    const apart = every === 'hour' ? hours : 24
    for (let clock = hour % apart; clock < 24; clock += apart) {
      const at = fromWall(day + clock * HOUR + minute * MINUTE, zone)
      if (at > after) return at
    }
  }
}

export function readTiming({ every, hours = 1, time, days, zone }) {
  if (!EVERY.includes(every) || !HOURS.includes(hours)) throw invalid()
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw invalid('Give the time as hours and minutes, such as 08:00.')
  if (!Array.isArray(days) || !days.every((day) => ALL_DAYS.includes(day))) throw invalid()
  if (days.length === 0) throw invalid('Choose at least one day.')
  if (!isZone(zone)) throw invalid()
  return { every, ...(every === 'hour' && hours > 1 && { hours }), time, days: ALL_DAYS.filter((day) => days.includes(day)), zone }
}
