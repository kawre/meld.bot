import { locale, t } from '../../src/i18n'
import { plainProblem } from '../../src/lib/technical'
import type { Chat } from '../../src/types'

/** The last message without Markdown marks, for the list preview. */
export function preview({ messages }: Chat) {
  const last = messages.findLast(({ text, error, files }) => text || error || files?.length)
  if (!last) return ''
  const text = (last.text || (last.error && plainProblem(last.error).text) || last.files![0].name)
    .slice(0, 400)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}|>|[-*+])\s+/gm, '')
    .replace(/[*`|]|__|~~/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return last.role === 'user' ? t('You: {text}', { text }) : text
}

/** Time as in Messages: the hour, "yesterday", the weekday or the date. */
export function when(at: number, now = Date.now()) {
  const date = new Date(at)
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0)
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000)
  if (days <= 0) return date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return t('yesterday')
  if (days < 7) return date.toLocaleDateString(locale(), { weekday: 'long' })
  return date.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', year: 'numeric' })
}

/** When this part of the chat began, e.g. "Today 18:53". */
export function stamp(at: number) {
  const date = new Date(at)
  const midnight = new Date().setHours(0, 0, 0, 0)
  const hour = date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
  if (at >= midnight) return t('Today {hour}', { hour })
  if (at >= midnight - 86_400_000) return t('Yesterday {hour}', { hour })
  return `${date.toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}, ${hour}`
}
