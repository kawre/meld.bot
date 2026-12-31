import { locale, t } from '../i18n/index.ts'

const DAY = 86_400_000
const dayOf = (time: number) => new Date(time).setHours(0, 0, 0, 0)

/** The time of a message that opens a new day of the chat. Messages without a time do not count. */
export function openedDay(rows: readonly { at?: number }[], index: number) {
  const at = rows[index]?.at
  if (at === undefined) return
  let last = index - 1
  while (last >= 0 && rows[last].at === undefined) last--
  const before = rows[last]?.at
  return before === undefined || dayOf(at) !== dayOf(before) ? at : undefined
}

const dateOf = (at: number, now: number, weekday?: 'long') => {
  const date = new Date(at)
  const thisYear = date.getFullYear() === new Date(now).getFullYear()
  return date.toLocaleDateString(locale(), { day: 'numeric', month: 'long', ...(thisYear ? { weekday } : { year: 'numeric' }) })
}

export function dayName(at: number, now = Date.now()) {
  const days = Math.round((dayOf(now) - dayOf(at)) / DAY)
  if (days <= 0) return t('Today')
  if (days === 1) return t('Yesterday')
  const name = dateOf(at, now, 'long')
  return name.charAt(0).toLocaleUpperCase(locale()) + name.slice(1)
}

export const hourOf = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })

export const momentOf = (at: number, now = Date.now()) => `${dateOf(at, now)}, ${hourOf(at)}`
