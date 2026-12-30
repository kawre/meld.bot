const MAX = 40
const LONGEST_TOPIC = 32

export const NAMING =
  'the area or topic in one to three words, at most 32 characters, in the language of the user, e.g. "Stock market" or "Travel"; something narrower, e.g. "Kitchen renovation", only for one separate matter. Never just the name of a person or an agent'

export function topicOf(goal) {
  const topic = (goal ?? '').split(/[,.;:()\n\u2013\u2014]/)[0].replace(/\s+/g, ' ').trim()
  if (!topic || topic.length > LONGEST_TOPIC || topic.split(' ').length > 3) return undefined
  return topic[0].toUpperCase() + topic.slice(1)
}

/**
 * The title of a new chat until an agent or the user gives a better one: the beginning of the question, in whole words.
 * @param {{text: string, files?: {name: string}[]}} question
 */
export function titleOf({ text, files }) {
  const all = (text || files?.[0].name || '').replace(/\s+/g, ' ').trim()
  const letters = [...all]
  if (letters.length <= MAX) return all
  const start = letters.slice(0, MAX).join('')
  const end = letters[MAX] === ' ' ? start.length : start.lastIndexOf(' ')
  // A single very long word, e.g. an address, is cut anywhere.
  return `${start.slice(0, end > MAX / 3 ? end : undefined).replace(/[\s.,:;!?-]+$/, '')}…`
}

/** Whether nobody has named the chat yet. Older chats got the first 80 characters of the question instead. */
export function isUnnamed({ title, messages: [question] }) {
  if (!question) return false
  const old = (question.text || question.files?.[0].name || '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return title === titleOf(question) || title === old
}
