const MAX = 40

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
