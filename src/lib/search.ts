import type { Chat, Message } from '../types.ts'

/** Accents do not matter, and letters keep their places so that a fragment can be cut out. The Polish crossed l is a letter of its own, not an accent. */
const fold = (text: string) =>
  [...text.normalize()].map((sign) => {
    const plain = sign.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace('\u0142', 'l')
    return plain.length === sign.length ? plain : sign
  }).join('')

const BEFORE = 40
const AFTER = 160

export type Found = { chat: Chat; /** Where the words are, when not only in the title. */ message?: Message; snippet?: [before: string, hit: string, after: string] }

/** Chats with all the words in the title or in one message, newest first. */
export function findChats(chats: Chat[], query: string): Found[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  const newest = [...chats].sort((a, b) => b.updatedAt - a.updatedAt)
  if (words.length === 0) return newest.map((chat) => ({ chat }))
  const has = (text: string) => {
    const folded = fold(text)
    return words.every((word) => folded.includes(word))
  }
  return newest.flatMap((chat): Found[] => {
    // The latest mention is usually the one being looked for.
    const message = chat.messages.findLast(({ text }) => text && has(text))
    if (message) return [{ chat, message, snippet: cut(message.text, words) }]
    return has(chat.title) ? [{ chat }] : []
  })
}

function cut(source: string, words: string[]): [string, string, string] {
  const text = source.normalize()
  const folded = fold(text)
  const whole = folded.indexOf(words.join(' '))
  const at = whole >= 0 ? whole : folded.indexOf(words[0])
  const length = whole >= 0 ? words.join(' ').length : words[0].length
  // The edge may fall in the middle of an emoji.
  const plain = (part: string) => part.replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '').replace(/[*`#>|~]+/g, '').replace(/\s+/g, ' ')
  const from = Math.max(0, at - BEFORE)
  return [(from > 0 ? '…' : '') + plain(text.slice(from, at)), text.slice(at, at + length), plain(text.slice(at + length, at + length + AFTER))]
}
