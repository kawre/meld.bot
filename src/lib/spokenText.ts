export type Span = readonly [from: number, to: number]

export function markSpoken(spans: readonly Span[], before: string, after: string, spoken: boolean): readonly Span[] {
  if (before === after) return spans
  const shorter = Math.min(before.length, after.length)
  let start = 0
  while (start < shorter && before[start] === after[start]) start++
  let tail = 0
  while (tail < shorter - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++
  const end = before.length - tail
  const shift = after.length - before.length
  const moved = spans.flatMap(([from, to]): Span[] => [[from, Math.min(to, start)], [Math.max(from, end) + shift, to + shift]])
  if (spoken) moved.push([start, after.length - tail])
  const joined: [number, number][] = []
  for (const [from, to] of moved.filter(([from, to]) => from < to).sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1)
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else joined.push([from, to])
  }
  return joined
}

export function splitSpoken(text: string, spans: readonly Span[]) {
  const pieces: { text: string; spoken: boolean }[] = []
  let at = 0
  for (const [from, to] of spans) {
    if (from > at) pieces.push({ text: text.slice(at, from), spoken: false })
    pieces.push({ text: text.slice(from, to), spoken: true })
    at = to
  }
  if (at < text.length) pieces.push({ text: text.slice(at), spoken: false })
  return pieces
}
