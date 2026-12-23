// Keeps the text of tokens out of what people read and the server saves.

const HIDDEN = '•••'
/** A shorter beginning of a token says nothing and would match ordinary words. */
const START = 6

/** In base64 a text looks different depending on what precedes it, so there are three ways to write it down. */
const base64 = (value) =>
  [0, 1, 2].map((before) => btoa(' '.repeat(before) + value).slice(before && before + 1, Math.floor(((before + value.length) * 8) / 6)))

/** The token as other programs may write it down. */
function formsOf(value) {
  const encoded = base64(value)
  const inJson = JSON.stringify(value).slice(1, -1)
  return [
    value, encodeURIComponent(value), inJson, inJson.replaceAll('/', '\\/'),
    ...encoded, ...encoded.map((one) => one.replaceAll('+', '-').replaceAll('/', '_')),
  ]
}

/** Hides the given tokens in texts, and in lists and objects with texts. Tokens are printable ASCII. */
export function createMask(tokens = []) {
  const values = new Set()
  let pattern
  /** What did not change stays the same object, because others recognize changes by that. */
  let done = new WeakMap()

  function add(value) {
    if (values.has(value)) return
    values.add(value)
    const forms = [...new Set([...values].flatMap(formsOf))].sort((a, b) => b.length - a.length)
    pattern = new RegExp(forms.map(RegExp.escape).join('|'), 'gi')
    done = new WeakMap()
  }
  tokens.forEach(add)

  function clean(text) {
    const next = text.replace(pattern, HIDDEN)
    // A text cut short, or still being written, can end in the middle of a token.
    for (const value of values) {
      for (let size = Math.min(value.length - 1, next.length); size >= START; size--) {
        if (next.endsWith(value.slice(0, size))) return next.slice(0, -size) + HIDDEN
      }
    }
    return next
  }
  function hide(data) {
    if (values.size === 0) return data
    if (typeof data === 'string') return clean(data)
    if (typeof data !== 'object' || !data) return data
    if (done.has(data)) return done.get(data)
    const entries = Object.entries(data).map(([key, value]) => [key, hide(value)])
    const changed = entries.some(([key, value]) => value !== data[key])
    const next = !changed ? data : Array.isArray(data) ? entries.map(([, value]) => value) : Object.fromEntries(entries)
    done.set(data, next)
    return next
  }
  return { add, hide }
}
