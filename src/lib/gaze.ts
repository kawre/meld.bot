import type { Direction } from '../skin/contract'

export type Point = { x: number; y: number }

// What the user is writing right now, shared by the computer (attention.ts) and the phone (mobile/src/attention.ts). No DOM.

/** After this long without typing the agent looks back where it did before, in milliseconds. */
export const LASTS = 4000

/** The cursor on the screen. Null when the user is not writing. */
let point: Point | null = null
const listeners = new Set<() => void>()

export function attend(next: Point | null) {
  if (next === point) return
  point = next
  for (const listener of listeners) listener()
}
export const attended = () => point
export function onAttend(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const part = (distance: number, whole: number) => Math.round(20 * Math.max(-1, Math.min(1, distance / whole))) / 20

/** Which way to look from here, in steps coarse enough that not every letter moves the eyes. */
export const directionTo = (from: Point, to: Point, screen: { width: number; height: number }): Direction =>
  ({ x: part(to.x - from.x, screen.width / 3), y: part(to.y - from.y, screen.height / 4) })
