import type { LiveSpeech } from '../types.ts'
import { RATE } from './wav.ts'

const CHUNK = RATE * 0.4

type Options = {
  id: string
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

export function liveDictation({ id, send, onText }: Options) {
  let waiting: Int16Array[] = []
  let size = 0
  let seq = 0
  let busy = false
  let over = false
  let open = false

  const release = () => {
    if (!open || busy) return
    open = false
    void send({ id, seq, end: true }).catch(() => {})
  }

  async function flush() {
    if (busy || over || size < CHUNK) return
    const data = encode(waiting)
    waiting = []
    size = 0
    busy = true
    try {
      const { live, text } = await send({ id, seq: seq++, data })
      open = live
      if (!live) over = true
      else if (!over && text) onText(text)
    } catch {
      over = true
    } finally {
      busy = false
    }
    if (over) release()
    else void flush()
  }

  return {
    push(samples: Int16Array) {
      if (over || !samples.length) return
      waiting.push(samples)
      size += samples.length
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
