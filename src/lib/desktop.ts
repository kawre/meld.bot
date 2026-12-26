import type { DesktopInput } from '../types.ts'

const MAX_TEXT = 100
const MAX_STEPS = 20
const NAMED = /^(Enter|Backspace|Delete|Insert|Tab|Escape|Arrow(Up|Down|Left|Right)|Home|End|Page(Up|Down)|F([1-9]|1[0-2]))$/

type Pressed = { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean; isComposing?: boolean; getModifierState?(name: string): boolean }

export function inputOfKey(event: Pressed): DesktopInput | undefined {
  const { key, altKey, metaKey, shiftKey } = event
  if (event.isComposing) return
  const single = [...key].length === 1
  if (single && event.getModifierState?.('AltGraph')) return { action: 'type', text: key }
  const ctrlKey = event.ctrlKey || metaKey
  if (single && !ctrlKey && (!altKey || key > '~')) return { action: 'type', text: key }
  if (ctrlKey && key.toLowerCase() === 'v') return
  if (!NAMED.test(key) && !(single && /^[a-z0-9 =+\-,./]$/i.test(key))) return
  const modifiers = [ctrlKey && 'ctrl', altKey && 'alt', shiftKey && 'shift'].filter((one) => one !== false) as ('ctrl' | 'alt' | 'shift')[]
  return { action: 'key', key, ...(modifiers.length > 0 && { with: modifiers }) }
}

export function textInputs(text: string): DesktopInput[] {
  const signs = [...text.replace(/\r\n?/g, '\n').replaceAll('\0', '')]
  const parts: DesktopInput[] = []
  let part = ''
  for (const sign of signs) {
    if (part.length + sign.length > MAX_TEXT) {
      parts.push({ action: 'type', text: part })
      part = ''
    }
    part += sign
  }
  if (part) parts.push({ action: 'type', text: part })
  return parts
}

type Size = { width: number; height: number }
type Look = { scale: number; left: number; top: number }

export function pointIn(at: { x: number; y: number }, box: Size, aspect: number, { scale, left, top }: Look = { scale: 1, left: 0, top: 0 }) {
  const width = Math.min(box.width, box.height * aspect)
  const height = width / aspect
  const x = (at.x - box.width / 2 - left) / scale / width + 0.5
  const y = (at.y - box.height / 2 - top) / scale / height + 0.5
  return x >= 0 && x < 1 && y >= 0 && y < 1 ? { x, y } : undefined
}

export function createSender(post: (input: DesktopInput) => Promise<unknown>, onProblem: (message: string | undefined) => void) {
  let queue: DesktopInput[] = []
  let busy = false
  let closed = false

  function add(input: DesktopInput) {
    const last = queue.at(-1)
    if (input.action === 'move' && last?.action === 'move') queue[queue.length - 1] = input
    else if (input.action === 'type' && last?.action === 'type' && last.text.length + input.text.length <= MAX_TEXT) queue[queue.length - 1] = { action: 'type', text: last.text + input.text }
    else if (input.action === 'scroll' && last?.action === 'scroll') {
      const steps = Math.max(-MAX_STEPS, Math.min(MAX_STEPS, last.steps + input.steps))
      if (steps === 0) queue.pop()
      else queue[queue.length - 1] = { ...input, steps }
    } else queue.push(input)
  }

  async function run() {
    if (busy) return
    busy = true
    while (queue.length > 0 && !closed) {
      try {
        await post(queue.shift()!)
        if (!closed) onProblem(undefined)
      } catch (error) {
        queue = []
        if (!closed) onProblem((error as Error).message)
      }
    }
    busy = false
  }

  return {
    send(...inputs: DesktopInput[]) {
      if (closed) return
      inputs.forEach(add)
      void run()
    },
    close() {
      closed = true
      queue = []
    },
  }
}
