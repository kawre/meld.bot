import { type RefObject, useEffect, useState } from 'react'
import type { Direction } from '../skin/contract'
import { attend, attended, directionTo, LASTS, onAttend, type Point } from './gaze'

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

/** Which way to look from here to see what the user writes. */
export function useAttention(seat: RefObject<HTMLElement | null>, on = true) {
  const [gaze, setGaze] = useState<Direction>()
  useEffect(() => {
    if (!on) return
    const look = () => {
      const point = attended()
      const box = point && seat.current?.getBoundingClientRect()
      if (!point || !box) return setGaze(undefined)
      const next = directionTo({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, point, { width: innerWidth, height: innerHeight })
      setGaze((now) => (now?.x === next.x && now.y === next.y ? now : next))
    }
    look()
    return onAttend(look)
  }, [seat, on])
  return gaze
}
