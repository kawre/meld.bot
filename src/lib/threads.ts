import { t } from '../i18n/index.ts'
import type { Chat, Deed, Message } from '../types.ts'

/** A message in the main chat that a side thread has sent. */
export const THREAD = 'thread'
/** The server takes no more than this from another chat. */
export const MAX_QUOTE = 1500

export const mainOf = (chats: Chat[]) => chats.find(({ main }) => main)

/** Side threads in the order the user gave them. One that has just been started, and has no place yet, comes last. */
export const threadsOf = (chats: Chat[], archived = false) =>
  chats.filter((chat) => !chat.main && !chat.workflow && Boolean(chat.archived) === archived).sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || a.updatedAt - b.updatedAt)

/** The ids with one of them moved to the place of another. */
export function moved(ids: string[], id: string, to: number) {
  const others = ids.filter((one) => one !== id)
  return [...others.slice(0, to), id, ...others.slice(to)]
}

/** The last thing said in a chat, in one line. */
export function lastLine({ messages }: Chat) {
  const last = messages.findLast(({ text, step, by }) => text && !step && !by)
  return last ? inLine(last.text).slice(0, 160) : ''
}

/** Text without the marks of Markdown, for places with no room for formatting. */
export const inLine = (text: string) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_`>|]+/g, '').replace(/\s+/g, ' ').trim()

/** What goes along when a thread is opened from a message. */
export const quoteOf = ({ text }: Pick<Message, 'text'>) => text.trim().slice(0, MAX_QUOTE)

/** Whether there is anything in a thread that could be told to the main chat. */
export const hasOutcome = (chat: Chat) => !chat.main && !chat.workflow && chat.messages.some(({ role, text, step }) => role === 'assistant' && text && !step)

/** The main chat goes by the name of the agent, whatever it was called before it became the main one. */
export const nameOf = ({ main, title }: Pick<Chat, 'main' | 'title'>) => (main ? 'Meld Bot' : title)

export const passedFrom = (chat?: Pick<Chat, 'main' | 'title'>) =>
  chat?.main ? t('Passed on from the main chat') : chat ? t('Passed on from: {title}', { title: chat.title }) : t('Passed on from another chat')

export function openedBy<T extends { chat: Chat }>(deeds: Deed[], threadOf?: (deed: Deed) => T | undefined) {
  const found = new Map<string, T & { note: string }>()
  for (const deed of deeds) {
    const one = threadOf?.(deed)
    if (!one) continue
    const latest = lastLine(one.chat) || one.chat.goal
    found.set(one.chat.id, { ...one, note: [deed.kind === 'message_thread' && t('Passed on here'), latest].filter(Boolean).join(' · ') || t('Thread') })
  }
  return [...found.values()]
}
