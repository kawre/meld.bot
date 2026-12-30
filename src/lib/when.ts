import { locale, t } from '../i18n/index.ts'

/** Time as in Messages: the hour, "yesterday", the weekday or the date. */
export function when(at: number, { now = Date.now(), short = false } = {}) {
  const date = new Date(at)
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0)
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000)
  if (days <= 0) return date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return t('yesterday')
  if (days < 7) return date.toLocaleDateString(locale(), { weekday: short ? 'short' : 'long' })
  const year = date.getFullYear() !== new Date(now).getFullYear()
  if (short) return date.toLocaleDateString(locale(), year ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' })
  return date.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', year: 'numeric' })
}
