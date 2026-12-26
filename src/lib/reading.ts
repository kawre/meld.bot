import type { Chat, Message, Turn } from '../types.ts'

type Seen = { id: string; text?: string }
export type Reading = { chat: string | null; live: boolean; line?: string; seen: ReadonlyMap<string, Seen> }
type Now = { chat: string | null; present: boolean; online: boolean; chats: Chat[]; turns: Record<string, Turn> }

export const unopened: Reading = { chat: null, live: false, seen: new Map() }

const messagesOf = (chat: Chat, turn?: Turn): Message[] => (turn ? [...chat.messages, ...turn.tail] : chat.messages)
const lastSaid = (messages: Message[]) => messages.findLastIndex(({ role, by }) => role === 'user' && !by)

function firstNew(chat: Chat, turn: Turn | undefined, seen?: Seen) {
  const all = messagesOf(chat, turn)
  const placeOf = (id?: string) => all.findIndex((message) => message.id === id)
  const at = seen ? placeOf(seen.id) : -1
  const marked = chat.unread && chat.unreadFrom ? placeOf(chat.unreadFrom) : -1
  if (at < 0 && marked < 0) return
  const unread = marked >= 0 ? marked : chat.unread ? 0 : chat.messages.length
  const grown = at >= 0 && seen?.text !== undefined && seen.text !== all[at].text
  const next = at < 0 || grown ? at : at + 1
  return all[Math.max(unread, next, lastSaid(all) + 1)]?.id
}

export function lineOf({ live, line, seen }: Reading, chat?: Chat, turn?: Turn) {
  if (!chat) return
  const from = (live ? undefined : firstNew(chat, turn, seen.get(chat.id))) ?? line
  if (!from) return
  const all = messagesOf(chat, turn)
  return all.findIndex(({ id }) => id === from) > lastSaid(all) ? from : undefined
}

export function follow(before: Reading, { chat, present, online, chats, turns }: Now): Reading {
  const live = present && online
  if (before.chat === chat && before.live === live) return before
  const find = (id: string | null) => chats.find((one) => one.id === id)
  let { seen } = before
  const left = before.live ? find(before.chat) : undefined
  const last = left && messagesOf(left, turns[left.id]).at(-1)
  if (left && last) {
    const known = seen.get(left.id)
    if (known?.id !== last.id || known.text !== last.text) {
      const dropped = before.chat === chat && present
      seen = new Map(seen).set(left.id, { id: last.id, ...(!dropped && { text: last.text }) })
    }
  }
  const next = { chat, live: false, line: before.chat === chat ? before.line : undefined, seen }
  return live ? { ...next, live, line: lineOf(next, find(chat), chat ? turns[chat] : undefined) } : next
}

export function rowFrom(rows: Message[], all: Message[], line?: string) {
  const at = line ? all.findIndex(({ id }) => id === line) : -1
  if (at < 0) return
  const starts = new Set(rows.map(({ id }) => id))
  return all.slice(at).find(({ id }) => starts.has(id))?.id
}
