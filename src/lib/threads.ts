import { above } from '../../core/tree.js'
import { t } from '../i18n/index.ts'
import type { Chat, Message } from '../types.ts'

/** A message in the main chat that a side thread has sent. */
export const THREAD = 'thread'
/** The server takes no more than this from another chat. */
export const MAX_QUOTE = 1500

export const mainOf = (chats: Chat[]) => chats.find(({ main }) => main)

/** Side threads in the order the user gave them. One that has just been started, and has no place yet, comes last. */
export const threadsOf = (chats: Chat[], archived = false) =>
  chats.filter((chat) => !chat.main && !chat.workflow && Boolean(chat.archived) === archived).sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || a.updatedAt - b.updatedAt)

/** A thread with those that hang under it, in the order the user gave them. */
export type Branch = { chat: Chat; children: Branch[] }

/**
 * The threads of a list as a tree. When the parent of one is not on this list, e.g. because it is in the archive, the
 * nearest thread above that is on it takes its place, so nothing ever disappears. A circle in damaged data is cut open.
 */
export function treeOf(chats: Chat[], archived = false): Branch[] {
  const all = new Map(chats.map((chat) => [chat.id, chat]))
  const find = (id: string) => all.get(id)
  const listed = new Map(threadsOf(chats, archived).map((chat): [string, Branch] => [chat.id, { chat, children: [] }]))
  const top: Branch[] = []
  for (const branch of listed.values()) {
    const { id } = branch.chat
    const path = above(id, find)
    const round = path.length > 0 && find(path.at(-1)!)?.parent === id
    const near = round ? undefined : path.find((one) => listed.has(one))
    ;(near ? listed.get(near)!.children : top).push(branch)
  }
  return top
}

export type TreeRow = Branch & { depth: number; /** The one it hangs under. */ under?: Chat; /** For each level from the first one under the top: whether its line goes on below this row. */ lines: boolean[] }

/** The tree as rows from top to bottom, without what lies in folded branches. */
export function rowsOf(tree: Branch[], folded: readonly string[] = []): TreeRow[] {
  const rows: TreeRow[] = []
  const left = tree.map((branch): TreeRow => ({ ...branch, depth: 0, lines: [] })).reverse()
  while (left.length > 0) {
    const row = left.pop()!
    rows.push(row)
    if (folded.includes(row.chat.id)) continue
    const next = row.children.map((branch, at): TreeRow => ({ ...branch, depth: row.depth + 1, under: row.chat, lines: [...row.lines, at < row.children.length - 1] }))
    left.push(...next.reverse())
  }
  return rows
}

/** Everything under a thread, however deep. */
export const below = ({ children }: Pick<Branch, 'children'>) => rowsOf(children).map(({ chat }) => chat)

/** The thread with those that hang beside it, under the same one. */
export function besides(tree: Branch[], id: string): string[] {
  const beside = [tree, ...rowsOf(tree).map(({ children }) => children)].find((group) => group.some(({ chat }) => chat.id === id))
  return beside?.map(({ chat }) => chat.id) ?? []
}

/** The ids of the whole tree from top to bottom, with one group of threads that hang together in a new order. */
export function orderWith(tree: Branch[], group: string[]): string[] {
  const placed = (branches: Branch[]) =>
    branches.some(({ chat }) => chat.id === group[0]) ? group.flatMap((id) => branches.find(({ chat }) => chat.id === id) ?? []) : [...branches]
  const ids: string[] = []
  const left = placed(tree).reverse()
  while (left.length > 0) {
    const { chat, children } = left.pop()!
    ids.push(chat.id)
    left.push(...placed(children).reverse())
  }
  return ids
}

/** The ids of the threads above one, the nearest first. */
export const pathTo = (chats: Chat[], id: string) => above(id, (one) => chats.find((chat) => chat.id === one))

/** Where a thread can be moved: neither under itself nor under what hangs below it. */
export function placesFor(chats: Chat[], id: string): TreeRow[] {
  const all = new Map(chats.map((chat) => [chat.id, chat]))
  return rowsOf(treeOf(chats)).filter(({ chat }) => chat.id !== id && !above(chat.id, (one) => all.get(one)).includes(id))
}

/** The thread a new one hangs under when it is opened from this chat. */
export const parentFrom = (chat?: Chat) => (chat && !chat.main && !chat.workflow ? chat.id : undefined)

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
