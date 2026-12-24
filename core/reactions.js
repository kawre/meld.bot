// Emoji reactions to messages. The interface uses this file too, so it stays plain.

/** Under this key lies the user's reaction; every other key is the id of an agent. */
export const USER = 'user'
export const COMMON = ['👍', '❤️', '😂', '😮', '😢', '🙏']
/** Older ones are marked as told but not listed, so that a note stays short. */
const MOST_NOTES = 10
const QUOTED = 40

/** A quick look before sending; the server checks properly. */
export const looksLikeEmoji = (text) =>
  text.length <= 24 && !/[A-Za-z\s]/.test(text) && (text.codePointAt(0) >= 0xa9 || /^[#*0-9]\uFE0F?\u20E3$/.test(text))

/**
 * The message with one person's reaction set, or removed with null. The same object when nothing changes.
 * @template {{reactions?: Record<string, string>}} M
 * @param {M} message
 * @param {string} who
 * @param {string | null} emoji
 * @returns {M}
 */
export function withReaction(message, who, emoji) {
  if ((message.reactions?.[who] ?? null) === emoji) return message
  const { reactions, ...rest } = message
  const { [who]: _, ...others } = reactions ?? {}
  const next = emoji ? { ...others, [who]: emoji } : others
  return Object.keys(next).length > 0 ? { ...rest, reactions: next } : rest
}

/** A finished reply was built from the chat as it was at the start; reactions added since then come from the saved one. */
export function keepReactions(saved, messages) {
  const now = new Map(saved.map((message) => [message.id, message]))
  return messages.map((message) => {
    const known = now.get(message.id)
    if (!known || (known.reactions === message.reactions && known.heard === message.heard)) return message
    const { reactions: _, heard: __, ...rest } = message
    return { ...rest, ...(known.reactions && { reactions: known.reactions }), ...(known.heard && { heard: known.heard }) }
  })
}

function describe({ role, text, files, reactions }) {
  const words = [...text.replace(/\s+/g, ' ').trim()]
  const start = words.length > QUOTED ? `${words.slice(0, QUOTED).join('').trim()}…` : words.join('')
  const what = start ? ` "${start}"` : files?.length ? ` with the file "${files[0].name}"` : ''
  return `[The user reacted with ${reactions[USER]} to ${role === 'assistant' ? 'your' : 'their own'} message${what}]`
}

/**
 * Adds to the last message a note about the user's new reactions. The note goes to the model and never shows in the chat;
 * `heard` remembers what the model already knows. The same array when there is nothing new.
 * @param {import('../src/types.ts').Message[]} messages ending with the question about to be sent
 */
export function tell(messages) {
  const news = messages.filter(({ reactions, heard }) => reactions?.[USER] && reactions[USER] !== heard)
  if (news.length === 0) return messages
  const marked = messages.map((message) => (news.includes(message) ? { ...message, heard: message.reactions[USER] } : message))
  const last = marked.at(-1)
  return [...marked.slice(0, -1), { ...last, note: [last.note, ...news.slice(-MOST_NOTES).map(describe)].filter(Boolean).join('\n') }]
}
