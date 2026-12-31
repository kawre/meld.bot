import type { LiveSpeech } from '../types.ts'
import { addSpoken, RATE } from './wav.ts'

const CHUNK = RATE * 0.4
const RETRY = RATE * 2
const KEPT = RATE * 20

type Options = {
  newId(): string
  send(chunk: { id: string; seq: number; data?: string; end?: boolean }): Promise<LiveSpeech>
  onText(text: string): void
}

function encode(parts: Int16Array[]) {
  let bytes = ''
  for (const part of parts) {
    const view = new Uint8Array(part.buffer, part.byteOffset, part.byteLength)
    for (let at = 0; at < view.length; at += 8192) bytes += String.fromCharCode(...view.subarray(at, at + 8192))
  }
  return btoa(bytes)
}

export function liveDictation({ newId, send, onText }: Options) {
  let id = newId()
  let waiting: Int16Array[] = []
  let size = 0
  let pause = 0
  let seq = 0
  let busy = false
  let over = false
  let open = false
  let worked = false
  let before = ''
  let shown = ''

  const release = () => {
    if (!open || busy) return
    open = false
    void send({ id, seq, end: true }).catch(() => {})
  }

  function restart(unheard: Int16Array[]) {
    release()
    id = newId()
    seq = 0
    before = shown
    waiting = [...unheard, ...waiting]
    size = waiting.reduce((sum, { length }) => sum + length, 0)
    pause = RETRY
  }

  async function flush() {
    if (busy || over || pause > 0 || size < CHUNK) return
    const sent = waiting
    waiting = []
    size = 0
    busy = true
    let live = false
    try {
      const answer = await send({ id, seq: seq++, data: encode(sent) })
      live = answer.live
      if (live && !over && answer.text) onText(shown = addSpoken(before, answer.text))
    } catch {}
    busy = false
    worked ||= live
    open = worked
    if (!worked) over = true
    if (over) release()
    else if (live) void flush()
    else restart(sent)
  }

  return {
    push(samples: Int16Array) {
      if (over || !samples.length) return
      waiting.push(samples)
      size += samples.length
      pause -= samples.length
      while (size > KEPT) size -= waiting.shift()!.length
      void flush()
    },
    stop() {
      over = true
      waiting = []
      release()
    },
  }
}

export type LiveDictation = ReturnType<typeof liveDictation>
