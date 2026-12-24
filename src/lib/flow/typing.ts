export type Hunk = { at: number; gone: string[]; fresh: string[] }
export type Line = { text: string; state?: 'gone' | 'new'; caret?: boolean }
export type Play = { path: string; before: string[]; hunks: Hunk[]; ends: number[]; time: number }

const LARGE = 4_000_000
const LETTER = 7
const ERASE = 320
const MOST = 3200

export const linesOf = (text: string) => (text === '' ? [] : text.replace(/\n$/, '').split('\n'))

export function hunksOf(before: string[], after: string[]): Hunk[] {
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start++
  let end = 0
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++
  const a = before.slice(start, before.length - end)
  const b = after.slice(start, after.length - end)
  if (a.length === 0 && b.length === 0) return []
  if (a.length === 0 || b.length === 0 || a.length * b.length > LARGE) return [{ at: start, gone: a, fresh: b }]
  const wide = b.length + 1
  const common = new Uint16Array((a.length + 1) * wide)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * wide + j] = a[i] === b[j] ? common[(i + 1) * wide + j + 1] + 1 : Math.max(common[(i + 1) * wide + j], common[i * wide + j + 1])
    }
  }
  const hunks: Hunk[] = []
  let open: Hunk | undefined
  let [i, j] = [0, 0]
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      open = undefined
      i++
      j++
      continue
    }
    if (!open) hunks.push((open = { at: start + i, gone: [], fresh: [] }))
    if (j >= b.length || (i < a.length && common[(i + 1) * wide + j] >= common[i * wide + j + 1])) open.gone.push(a[i++])
    else open.fresh.push(b[j++])
  }
  return hunks
}

const lettersOf = (lines: string[]) => lines.reduce((sum, line) => sum + line.trimStart().length + 1, 0)

export function playOf(path: string, before: string, after: string, pace = 1): Play | null {
  const lines = linesOf(before)
  const hunks = hunksOf(lines, linesOf(after))
  if (hunks.length === 0) return null
  const times = hunks.map(({ gone, fresh }) => (gone.length > 0 ? ERASE : 0) + (fresh.length > 0 ? Math.max(180, lettersOf(fresh) * LETTER) : 0))
  const scale = pace * Math.min(1, MOST / times.reduce((sum, time) => sum + time, 0))
  let sum = 0
  const ends = times.map((time) => (sum += time * scale))
  return { path, before: lines, hunks, ends, time: sum }
}

export function linesAt({ before, hunks, ends }: Play, time: number): Line[] {
  const shown: Line[] = []
  let from = 0
  for (const [index, { at, gone, fresh }] of hunks.entries()) {
    for (const text of before.slice(from, at)) shown.push({ text })
    from = at + gone.length
    const begun = ends[index - 1] ?? 0
    if (time < begun) {
      for (const text of gone) shown.push({ text })
      continue
    }
    const part = Math.min(1, (time - begun) / (ends[index] - begun))
    const whole = Math.max(180, lettersOf(fresh) * LETTER)
    const erase = gone.length === 0 ? 0 : fresh.length === 0 ? 1 : ERASE / (ERASE + whole)
    if (part < erase) {
      for (const [row, text] of gone.entries()) shown.push({ text, state: 'gone', ...(row === 0 && { caret: true }) })
      continue
    }
    let left = Math.ceil(lettersOf(fresh) * (erase === 1 ? 1 : (part - erase) / (1 - erase)))
    for (const text of fresh) {
      if (left <= 0) break
      const indent = text.length - text.trimStart().length
      const letters = text.length - indent + 1
      const typing = left < letters
      shown.push({ text: typing ? text.slice(0, indent + left) : text, state: 'new', ...(typing && { caret: true }) })
      left -= letters
    }
  }
  for (const text of before.slice(from)) shown.push({ text })
  return shown
}

export type Token = { text: string; kind?: 'word' | 'string' | 'note' | 'step' | 'number' }
const PYTHON = /(?<note>#.*)|(?<string>[rbfu]{0,2}(?:"""|''')|[rbfu]{0,2}"(?:\\.|[^"\\])*"?|[rbfu]{0,2}'(?:\\.|[^'\\])*'?)|(?<step>@\w+|\b(?:agent|check|ask|end|start|sh)(?=\())|(?<word>\b(?:False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|not|or|pass|raise|return|try|while|with|yield)\b)|(?<number>\b\d[\w.]*)/gi

export function tokensOf(lines: string[]): Token[][] {
  let quote = ''
  return lines.map((line) => {
    const tokens: Token[] = []
    const put = (text: string, kind?: Token['kind']) => text && tokens.push({ text, ...(kind && { kind }) })
    let at = 0
    if (quote) {
      const end = line.indexOf(quote)
      if (end < 0) return [{ text: line, kind: 'string' }]
      put(line.slice(0, end + 3), 'string')
      at = end + 3
      quote = ''
    }
    PYTHON.lastIndex = at
    for (let match = PYTHON.exec(line); match; match = PYTHON.exec(line)) {
      put(line.slice(at, match.index))
      const [text] = match
      const kind = (['note', 'string', 'step', 'word', 'number'] as const).find((name) => match!.groups![name] !== undefined)
      at = match.index + text.length
      const triple = /("""|''')$/.exec(text)?.[1]
      if (kind === 'string' && triple && text.length <= 5) {
        const end = line.indexOf(triple, at)
        if (end < 0) {
          put(line.slice(match.index), 'string')
          quote = triple
          at = line.length
          break
        }
        at = end + 3
      }
      put(line.slice(match.index, at), kind)
      PYTHON.lastIndex = at
    }
    put(line.slice(at))
    return tokens
  })
}
