// How threads hang under one another. A thread without a `parent` hangs right under the main chat.

/**
 * The ids above a thread, the nearest first, however deep it is. Damaged data can go round in a circle, so no id comes twice.
 * @param {string} id
 * @param {(id: string) => {parent?: string} | null | undefined} find
 * @returns {string[]}
 */
export function above(id, find) {
  const path = new Set()
  for (let next = find(id)?.parent; next && next !== id && !path.has(next); next = find(next)?.parent) path.add(next)
  return [...path]
}
