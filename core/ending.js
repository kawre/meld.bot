// The hidden last line of a reply: a title for the chat, the user's likely next message and whether the reply is worth a notification. Unlike a tool it costs
// no extra round with the model, and small models, which skip tools they are not asked for, write it too.

import { NAMING } from './title.js'

const LONGEST = { title: 40, next: 120, notify: 3 }
const START = /\s*<chat-(title|next|notify)>/
/** What may still turn out to be the start, and the whitespace before it. */
const MAYBE = /\s*(<(c(h(a(t(-[a-z]*)?)?)?)?)?)?$/
const TAG = /\s*<chat-(title|next|notify)>([\s\S]*?)(<\/chat-\1>|$)/g

export const ENDING =
  `End every final reply with one more line in exactly this form: <chat-title>Travel</chat-title><chat-next>Make it a three-day plan</chat-next><chat-notify>yes</chat-notify>
The app hides that line, so never mention it. chat-title is ${NAMING}. It names what the whole thread is about, going by its purpose if it has one, not a passing question or a side errand; empty after a mere greeting. chat-next is the message the user would most likely send you next: in their voice, ready to send, one short line of at most 36 characters with the action and subject first, never a question from you, empty only after small talk. Write it in everyday words too, about what they want and not how it is done: "Put it live", not "Merge #12 once CI passes". Both are in the language of the user. chat-notify is yes or no: whether the user, away from the app, should get a notification about this reply. no when it only confirms that you started or passed on work, reports a step on the way, or says nothing they need now. yes when it brings the answer or result they wait for, a problem, a deadline, or something they must decide or do. When unsure, yes.`

/** The same for the main chat, which has no title of its own. */
export const NEXT = ENDING.replace('<chat-title>Travel</chat-title>', '').replace(/chat-title is .*?greeting\. /, '').replace('Both are in', 'It is in')

export const withoutEnding = (text) => text.replace(TAG, '')

/**
 * Takes a reply in pieces and gives back what the user may see.
 * @param {(kind: 'title' | 'next' | 'notify', text: string) => void} onFound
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
      for (const { 0: mark, 1: kind, 2: inside, index } of held.matchAll(TAG)) {
        if (kind === 'notify' && withoutEnding(held.slice(index + mark.length)).trim()) continue
        const found = inside.replace(/\s+/g, ' ').trim()
        if (found && found.length <= LONGEST[kind]) onFound(kind, found)
      }
      const rest = withoutEnding(held)
      held = ''
      return rest.trimEnd()
    },
  }
}
