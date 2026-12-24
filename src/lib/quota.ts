import type { QuotaWindow } from '../types.ts'

export function remainingQuota(value: QuotaWindow | undefined, hours: 5 | 168, now = Date.now()) {
  if (!value || !Number.isFinite(value.used)) return {}
  const used = Math.min(100, Math.max(0, value.used))
  const remaining = Math.round(100 - used)
  const duration = hours * 3600
  const secondsLeft = (value.resetsAt ?? 0) - now / 1000
  if (!(secondsLeft > 0 && secondsLeft < duration)) return { remaining }
  const elapsed = duration - secondsLeft
  const projected = Math.max(0, Math.round(100 - used * duration / elapsed))
  return { remaining, projected }
}
