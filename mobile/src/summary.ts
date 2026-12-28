import { locale, t } from '../../src/i18n'
import { plainProblem } from '../../src/lib/technical'
import type { Chat, Message } from '../../src/types'

/** The last message without Markdown marks, for the list preview. */
export function preview({ messages }: Chat) {
  const last = messages.findLast(({ text, error, files }) => text || error || files?.length)
  if (!last) return ''
  return snippet(last, last.text || (last.error && plainProblem(last.error).text) || last.files![0].name)
}

export function searchPreview({ messages }: Chat, wanted: string) {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    const at = message.text.toLocaleLowerCase().indexOf(wanted)
    if (at < 0) continue
    if (at < 30) return snippet(message, message.text)
    const before = message.text.slice(at - 24, at)
    const space = before.search(/\s/)
    const start = space < 0 ? at : at - before.length + space + 1
    return snippet(message, `…${message.text.slice(start, start + 400)}`)
  }
}

function snippet(message: Message, raw: string) {
  const text = raw.slice(0, 400)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}|>|[-*+])\s+/gm, '')
    .replace(/[*`|]|__|~~/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return message.role === 'user' ? t('You: {text}', { text }) : text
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
