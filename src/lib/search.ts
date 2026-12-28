import type { Chat, Message } from '../types.ts'

const NON_ASCII = /[^\x00-\x7f]/

/** Accents do not matter, and letters keep their places so that a fragment can be cut out. The Polish crossed l is a letter of its own, not an accent. */
function foldNormalized(normalized: string) {
  if (!NON_ASCII.test(normalized)) return normalized.toLowerCase()
  return [...normalized].map((sign) => {
    if (sign.charCodeAt(0) < 128) return sign.toLowerCase()
    const plain = sign.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace('\u0142', 'l')
    return plain.length === sign.length ? plain : sign
  }).join('')
}

const fold = (text: string) => foldNormalized(NON_ASCII.test(text) ? text.normalize() : text)

type Folded = { raw: string; normalized: string; folded: string }
const messageCache = new WeakMap<Message, Folded>()

function foldedMessage(message: Message): Folded {
  const cached = messageCache.get(message)
  if (cached && cached.raw === message.text) return cached
  const normalized = NON_ASCII.test(message.text) ? message.text.normalize() : message.text
  const entry = { raw: message.text, normalized, folded: foldNormalized(normalized) }
  messageCache.set(message, entry)
  return entry
}

const BEFORE = 40
const AFTER = 160

export type Found = { chat: Chat; /** Where the words are, when not only in the title. */ message?: Message; snippet?: [before: string, hit: string, after: string] }

/** Chats with all the words in the title or in one message, newest first. */
export function findChats(chats: Chat[], query: string): Found[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  const newest = [...chats].sort((a, b) => b.updatedAt - a.updatedAt)
  if (words.length === 0) return newest.map((chat) => ({ chat }))
  const hasFolded = (folded: string) => words.every((word) => folded.includes(word))
  return newest.flatMap((chat): Found[] => {
    // The latest mention is usually the one being looked for.
    let matched: { message: Message; entry: Folded } | undefined
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      const message = chat.messages[i]
      if (!message.text) continue
      const entry = foldedMessage(message)
      if (hasFolded(entry.folded)) {
        matched = { message, entry }
        break
      }
    }
    if (matched) return [{ chat, message: matched.message, snippet: cut(matched.entry.normalized, matched.entry.folded, words) }]
    return hasFolded(fold(chat.title)) ? [{ chat }] : []
  })
}

function cut(text: string, folded: string, words: string[]): [string, string, string] {
  const whole = folded.indexOf(words.join(' '))
  const at = whole >= 0 ? whole : folded.indexOf(words[0])
  const length = whole >= 0 ? words.join(' ').length : words[0].length
  // The edge may fall in the middle of an emoji.
  const plain = (part: string) => part.replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '').replace(/[*`#>|~]+/g, '').replace(/\s+/g, ' ')
  const from = Math.max(0, at - BEFORE)
  return [(from > 0 ? '…' : '') + plain(text.slice(from, at)), text.slice(at, at + length), plain(text.slice(at + length, at + length + AFTER))]
}
