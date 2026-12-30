import { locale, t } from '../i18n/index.ts'

const DAY = 86_400_000
const dayOf = (time: number) => new Date(time).setHours(0, 0, 0, 0)

/** Whether a message opens a new day of the chat. */
export const opensDay = (at?: number, before?: number) => at !== undefined && (before === undefined || dayOf(at) !== dayOf(before))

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
