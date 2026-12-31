// Keeps the text of tokens out of what people read and the server saves.

const HIDDEN = '•••'
/** A shorter beginning of a token says nothing and would match ordinary words. */
const START = 6
const SHORTEST = 8
const binary = (text) => String.fromCharCode(...new TextEncoder().encode(text))

/** In base64 a text looks different depending on what precedes it, so there are three ways to write it down. */
const base64 = (value) =>
  [0, 1, 2].map((before) => btoa(' '.repeat(before) + value).slice(before && before + 1, Math.floor(((before + value.length) * 8) / 6)))

/** The token as other programs may write it down. */
function formsOf(value) {
  const encoded = base64(binary(value))
  const inJson = JSON.stringify(value).slice(1, -1)
  return [
    value, encodeURIComponent(value), inJson, inJson.replaceAll('/', '\\/'),
    ...encoded, ...encoded.map((one) => one.replaceAll('+', '-').replaceAll('/', '_')),
  ]
}

/** Hides the given tokens in texts, and in lists and objects with texts. One shorter than `SHORTEST` could not be told from ordinary words, so it stays. */
export function createMask(tokens = []) {
  const values = new Set()
  let pattern
  /** What did not change stays the same object, because others recognize changes by that. */
  let done = new WeakMap()

  function add(value) {
    if (value.length < SHORTEST || values.has(value)) return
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

const READY = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, HIDDEN],
  [/\b(authorization\\*["']?\s*[:=]\s*\\*["']?)(?:(?:bearer|basic|token|digest)\s+)?[^\s"'\\,;]+/gi, `$1${HIDDEN}`],
  [/\b(bearer\s+)[\w.~+/=-]{12,}/gi, `$1${HIDDEN}`],
  [/\b((?:set-)?cookie\\*["']?\s*[:=]\s*\\*["']?)[^\r\n"'\\]+/gi, `$1${HIDDEN}`],
  [/((?:api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|secret|token|passw(?:or)?d|passphrase|pwd|credentials?)\\*["']?\s*[:=]\s*)(?:\\+"[^"]*(?:"|$)|"(?:[^"\\]|\\.)*(?:"|$)|'[^']*(?:'|$)|[^\s"',;&}]+)/gi, `$1${HIDDEN}`],
  [/((?:^|\s)--?(?:password|passwd|passphrase|token|api-?key|access-?key|secret|auth)\s+)(?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^\s-]\S*)/gi, `$1${HIDDEN}`],
  [/((?:^|\s)(?:-u|--user)[\s=]+["']?[^\s:"']+:)[^\s"']+/g, `$1${HIDDEN}`],
  [/(\b[a-z][a-z\d+.-]{0,20}:\/\/[^\s/:@"']{0,200}:)[^\s/@"']+(?=@)/gi, `$1${HIDDEN}`],
  [/\b(?:[sr]k[-_](?=[\w-]*\d)[\w-]{10,}|gh[pousr]_\w{10,}|github_pat_\w{10,}|glpat-[\w-]{10,}|xox[a-z]-[\w-]{10,}|(?:AKIA|ASIA)[\dA-Z]{12,}|AIza[\w-]{20,}|npm_\w{20,}|hf_\w{20,}|hv[sbr]\.[\w-]{10,}|tskey-[\w-]{10,}|SG\.[\w-]{10,}\.[\w-]{10,}|eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)?)/g, HIDDEN],
]

export const redact = (text) => READY.reduce((clean, [pattern, next]) => clean.replace(pattern, next), text)
