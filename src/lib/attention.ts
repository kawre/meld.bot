import { type RefObject, useEffect, useState } from 'react'
import type { Direction } from '../skin/contract'

type Point = { x: number; y: number }

/** After this long without typing the agent looks back where it did before. */
const LASTS = 4000

/** What the user is writing right now: the cursor in the window. Null when they are not writing. */
let point: Point | null = null
const listeners = new Set<() => void>()
function attend(next: Point | null) {
  if (next === point) return
  point = next
  for (const listener of listeners) listener()
}

const canvas = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')

/** About where the cursor is. The browser does not tell that for a text field, and a look needs no more than this. */
function caretOf(field: HTMLTextAreaElement): Point {
  const box = field.getBoundingClientRect()
  const style = getComputedStyle(field)
  const left = parseFloat(style.paddingLeft)
  const room = Math.max(1, box.width - left - parseFloat(style.paddingRight))
  const line = field.value.slice(0, field.selectionEnd).split('\n').at(-1)!
  if (canvas) canvas.font = style.font
  // Text that does not fit in one line goes on from the left edge.
  const width = (canvas?.measureText(line).width ?? 0) % room
  return { x: box.left + left + width, y: box.top + box.height / 2 }
}

/** Lets the agents follow what the user writes in this field. */
export function useWriting(input: RefObject<HTMLTextAreaElement | null>, text: string) {
  useEffect(() => {
    const field = input.current
    if (!field || !text) return attend(null)
    let timer: ReturnType<typeof setTimeout>
    const leave = () => attend(null)
    const look = () => {
      clearTimeout(timer)
      if (document.activeElement !== field) return
      attend(caretOf(field))
      timer = setTimeout(leave, LASTS)
    }
    look()
    // The cursor can also move without a change in the text.
    field.addEventListener('keyup', look)
    field.addEventListener('pointerup', look)
    field.addEventListener('blur', leave)
    return () => {
      clearTimeout(timer)
      field.removeEventListener('keyup', look)
      field.removeEventListener('pointerup', look)
      field.removeEventListener('blur', leave)
    }
  }, [input, text])
  useEffect(() => () => attend(null), [])
}

const part = (distance: number, whole: number) => Math.round(20 * Math.max(-1, Math.min(1, distance / whole))) / 20

/** Which way to look from here to see what the user writes. */
export function useAttention(seat: RefObject<HTMLElement | null>, on = true) {
  const [gaze, setGaze] = useState<Direction>()
  useEffect(() => {
    if (!on) return
    const look = () => {
      const box = point && seat.current?.getBoundingClientRect()
      if (!point || !box) return setGaze(undefined)
      const x = part(point.x - box.left - box.width / 2, innerWidth / 3)
      const y = part(point.y - box.top - box.height / 2, innerHeight / 4)
      setGaze((now) => (now?.x === x && now.y === y ? now : { x, y }))
    }
    look()
    listeners.add(look)
    return () => {
      listeners.delete(look)
    }
  }, [seat, on])
  return gaze
}
