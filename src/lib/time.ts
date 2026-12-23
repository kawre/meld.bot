import { locale } from '../i18n/index.ts'

/** The hour for today, the date before that. */
export function shortTime(time: number) {
  const today = time >= new Date().setHours(0, 0, 0, 0)
  return new Date(time).toLocaleString(locale(), today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' })
}
