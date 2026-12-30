import { t } from '../i18n/index.ts'
import type { Quota, QuotaWindow } from '../types.ts'

export const exhausted = (quota: Quota | null | undefined) =>
  Boolean(quota?.rejected || [quota?.fiveHour, quota?.weekly].some((window) => window && window.used >= 100))

export function remainingQuota(value: QuotaWindow | undefined, hours: 5 | 168, now = Date.now()) {
  if (!value || !Number.isFinite(value.used)) return {}
  const used = Math.min(100, Math.max(0, value.used))
  const remaining = Math.round(100 - used)
  const secondsLeft = (value.resetsAt ?? 0) - now / 1000
  if (!(secondsLeft > 0)) return { remaining }
  const timeLeft = Math.min(100, Math.round(100 * secondsLeft / (hours * 3600)))
  return { remaining, timeLeft, minutesLeft: Math.ceil(secondsLeft / 60) }
}

export function untilReset(minutesLeft: number) {
  const days = Math.floor(minutesLeft / 1440)
  const hours = Math.floor(minutesLeft / 60) % 24
  const minutes = minutesLeft % 60
  return [
    days > 0 && t('{count} d', { count: days }),
    hours > 0 && t('{count} h', { count: hours }),
    days === 0 && minutes > 0 && t('{count} min', { count: minutes }),
  ].filter(Boolean).join(' ')
}
