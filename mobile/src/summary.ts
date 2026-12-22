import type { Chat } from '../../src/types'

/** Ostatnia wiadomość bez znaczników Markdowna, do podglądu na liście. */
export function preview({ messages }: Chat) {
  const last = messages.findLast(({ text, error, files }) => text || error || files?.length)
  if (!last) return ''
  const text = (last.text || last.error || last.files![0].name)
    .slice(0, 400)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}|>|[-*+])\s+/gm, '')
    .replace(/[*`|]|__|~~/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return last.role === 'user' ? `Ty: ${text}` : text
}

/** Czas jak w Wiadomościach: godzina, „wczoraj”, dzień tygodnia albo data. */
export function when(at: number, now = Date.now()) {
  const date = new Date(at)
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0)
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000)
  if (days <= 0) return date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'wczoraj'
  if (days < 7) return date.toLocaleDateString('pl-PL', { weekday: 'long' })
  return date.toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric', year: 'numeric' })
}

/** Kiedy zaczął się ten fragment rozmowy, np. „Dzisiaj 18:53”. */
export function stamp(at: number) {
  const date = new Date(at)
  const midnight = new Date().setHours(0, 0, 0, 0)
  const hour = date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
  if (at >= midnight) return `Dzisiaj ${hour}`
  if (at >= midnight - 86_400_000) return `Wczoraj ${hour}`
  return `${date.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}, ${hour}`
}
