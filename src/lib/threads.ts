import type { Chat, Message } from '../types.ts'

/** A message in the main chat that a side thread has sent. */
export const THREAD = 'thread'
/** The server takes no more than this from another chat. */
export const MAX_QUOTE = 1500

export const mainOf = (chats: Chat[]) => chats.find(({ main }) => main)

/** Side threads, the newest first. */
export const threadsOf = (chats: Chat[], archived = false) =>
  chats.filter((chat) => !chat.main && !chat.workflow && Boolean(chat.archived) === archived).sort((a, b) => b.updatedAt - a.updatedAt)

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

const DAY = 24 * 60 * 60 * 1000
export type Age = 'today' | 'yesterday' | 'week' | 'older'
/** Threads by the day they were last used on, so that a long list stays easy to scan. */
export function byAge(chats: Chat[], now = Date.now()): [age: Age, chats: Chat[]][] {
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  const ageOf = ({ updatedAt }: Chat): Age =>
    updatedAt >= midnight ? 'today' : updatedAt >= midnight - DAY ? 'yesterday' : updatedAt >= midnight - 6 * DAY ? 'week' : 'older'
  const groups = new Map<Age, Chat[]>()
  for (const chat of chats) {
    const age = ageOf(chat)
    groups.set(age, [...(groups.get(age) ?? []), chat])
  }
  return [...groups]
}

/** The main chat goes by the name of the agent, whatever it was called before it became the main one. */
export const nameOf = ({ main, title }: Pick<Chat, 'main' | 'title'>) => (main ? 'Meld Bot' : title)
