const HEADER = 44

export function toWav(samples: Float32Array, rate: number) {
  const wav = new DataView(new ArrayBuffer(HEADER + samples.length * 2))
  const write = (at: number, text: string) => [...text].forEach((sign, index) => wav.setUint8(at + index, sign.charCodeAt(0)))
  write(0, 'RIFF')
  wav.setUint32(4, wav.byteLength - 8, true)
  write(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 1, true)
  wav.setUint32(24, rate, true)
  wav.setUint32(28, rate * 2, true)
  wav.setUint16(32, 2, true)
  wav.setUint16(34, 16, true)
  write(36, 'data')
  wav.setUint32(40, samples.length * 2, true)
  samples.forEach((sample, index) => {
    const level = Math.max(-1, Math.min(1, sample))
    wav.setInt16(HEADER + index * 2, Math.round(level * (level < 0 ? 0x8000 : 0x7fff)), true)
  })
  return wav.buffer
}

export const RATE = 16_000

export const addSpoken = (text: string, heard: string) => (text && !/\s$/.test(text) ? `${text} ` : text) + heard
export const dropSpoken = (text: string, heard: string) => (heard && text.endsWith(heard) ? text.slice(0, -heard.length).replace(/ $/, '') : text)

const SURE = 3

const wordsOf = (text: string) => [...text.matchAll(/\S+/g)].map(({ 0: word, index }) => ({ at: index, word: word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || word }))

function placeOf(text: string, words: string) {
  const edge = (sign: string | undefined) => sign === undefined || /\s/.test(sign)
  for (let at = text.lastIndexOf(words); at >= 0; at = at ? text.lastIndexOf(words, at - 1) : -1) {
    if (edge(text[at - 1]) && edge(text[at + words.length])) return at
  }
  return -1
}

function untouched(text: string, before: string) {
  const words = wordsOf(before)
  for (let from = 0; from < words.length; from++) {
    const tail = before.slice(from ? words[from].at : 0)
    const at = placeOf(text, tail)
    if (at < 0) continue
    if (from === 0 || words.length - from >= SURE || at + tail.length === text.trimEnd().length) return { at, tail, edited: from }
  }
  return { at: -1, tail: '', edited: words.length }
}

function changes(from: string[], to: string[]) {
  let costs = [0, ...to.map((_, index) => index + 1)]
  for (const [row, word] of from.entries()) {
    const next = [row + 1]
    for (const [index, other] of to.entries()) next.push(Math.min(next[index] + 1, costs[index + 1] + 1, costs[index] + Number(other !== word)))
    costs = next
  }
  return costs
}

function restOf(before: string, heard: string, edited: number) {
  if (!edited) return heard
  const places = wordsOf(heard)
  const [old, now] = [wordsOf(before), places].map((words) => words.map(({ word }) => word))
  const head = changes(old.slice(0, edited), now)
  const tail = changes(old.slice(edited).reverse(), [...now].reverse()).reverse()
  const cost = (count: number) => head[count] + (edited < old.length ? tail[count] : 0)
  const off = (count: number) => Math.abs(count - edited)
  let split = 0
  for (let count = 1; count <= now.length; count++) {
    if (cost(count) < cost(split) || (cost(count) === cost(split) && off(count) < off(split))) split = count
  }
  return split < now.length ? heard.slice(split ? places[split].at : 0) : ''
}

export function swapSpoken(text: string, before: string, heard: string) {
  if (!before) return heard ? addSpoken(text, heard) : text
  const { at, tail, edited } = untouched(text, before)
  const rest = restOf(before, heard, edited)
  if (at < 0) return rest ? addSpoken(text, rest) : text
  if (!rest && at + tail.length === text.length) return dropSpoken(text, tail)
  return text.slice(0, at) + rest + text.slice(at + tail.length)
}

export function toSamples(rate: number, channels = 1) {
  const step = rate / RATE
  let left: number[] = []
  let from = 0
  return (sound: Float32Array | Int16Array) => {
    const scale = sound instanceof Int16Array ? 1 : 0x7fff
    for (let at = 0; at < sound.length; at += channels) left.push(sound[at] * scale)
    const out: number[] = []
    while (from + step <= left.length) {
      const [start, end] = [Math.floor(from), Math.max(Math.floor(from) + 1, Math.floor(from + step))]
      let sum = 0
      for (let at = start; at < end; at++) sum += left[at]
      out.push(Math.max(-0x8000, Math.min(0x7fff, Math.round(sum / (end - start)))))
      from += step
    }
    const used = Math.floor(from)
    left = left.slice(used)
    from -= used
    return Int16Array.from(out)
  }
}
