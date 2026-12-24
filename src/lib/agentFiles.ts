import { locale } from '../i18n/index.ts'
import type { AgentFile } from '../types'

/** Size and time of the last save, e.g. "12 kB · 3 May, 14:05". */
export function describeFile({ size, at }: AgentFile) {
  const large = size >= 1_000_000
  const amount = large ? size / 1_000_000 : Math.max(1, Math.round(size / 1000))
  const time = new Date(at)
  const day = time.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
  const hour = time.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
  return `${amount.toLocaleString(locale(), { maximumFractionDigits: 1 })} ${large ? 'MB' : 'kB'} · ${day}, ${hour}`
}

/** The list as people look for things: the newest on top. */
export const newestFirst = (files: AgentFile[]) => [...files].sort((a, b) => b.at - a.at)
