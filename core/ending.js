// The hidden last line of a reply: a title for the chat and the user's likely next message. Unlike a tool it costs
// no extra round with the model, and small models, which skip tools they are not asked for, write it too.

const LONGEST = { title: 40, next: 120 }
const START = /\s*<chat-(title|next)>/
/** What may still turn out to be the start, and the whitespace before it. */
const MAYBE = /\s*(<(c(h(a(t(-[a-z]*)?)?)?)?)?)?$/
const TAG = /\s*<chat-(title|next)>([\s\S]*?)(<\/chat-\1>|$)/g

export const ENDING =
  `End every final reply with one more line in exactly this form: <chat-title>Trip to Oslo</chat-title><chat-next>Make it a three-day plan</chat-next>
The app hides that line, so never mention it. chat-title is the topic of the chat in one to four words, at most 32 characters. Use a subject like "Travel" or "Stock market". Avoid personal and former agent names. Leave it empty after a mere greeting. chat-next is the message the user would most likely send you next: in their voice, ready to send, at most 60 characters, never a question from you, empty only after small talk. Write it in everyday words too, about what they want and not how it is done: "Put it live", not "Merge #12 once CI passes". Both are in the language of the user.`

/** The same for the main chat, which has no title of its own. */
export const NEXT = ENDING.replace('<chat-title>Trip to Oslo</chat-title>', '').replace(/chat-title is the topic.*?greeting\. /, '').replace('Both are in', 'It is in')

export const withoutEnding = (text) => text.replace(TAG, '')

/**
 * Takes a reply in pieces and gives back what the user may see.
 * @param {(kind: 'title' | 'next', text: string) => void} onFound
 */
export function createEnding(onFound) {
  let held = ''
  return {
    take(piece) {
      const text = held + piece
      const at = text.search(START)
      const safe = at >= 0 ? at : text.search(MAYBE)
      held = text.slice(safe)
      return text.slice(0, safe)
    },
    /** The message is over: what was held back is either the ending or ordinary text after all. */
    close() {
      for (const [, kind, inside] of held.matchAll(TAG)) {
        const found = inside.replace(/\s+/g, ' ').trim()
        if (found && found.length <= LONGEST[kind]) onFound(kind, found)
      }
      const rest = withoutEnding(held)
      held = ''
      return rest.trimEnd()
    },
  }
}
