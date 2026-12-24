import type { Box, Point } from './geometry.ts'

/** Where the board's zero is on the screen, and how large the board is. */
export type View = Point & { zoom: number }
export type Size = { width: number; height: number }

const LEAST = 0.25
const MOST = 1.75
const WHEEL_STEP = 0.05
const WHEEL_NOTCH = 25
export const clampZoom = (zoom: number) => Math.max(LEAST, Math.min(MOST, zoom))

export const toScreen = ({ x, y, zoom }: View, point: Point): Point => ({ x: x + point.x * zoom, y: y + point.y * zoom })
export const toBoard = ({ x, y, zoom }: View, point: Point): Point => ({ x: (point.x - x) / zoom, y: (point.y - y) / zoom })
export const moveBy = (view: View, x: number, y: number): View => ({ ...view, x: view.x + x, y: view.y + y })

function zoomTo(view: View, point: Point, next: number): View {
  const zoom = clampZoom(next)
  const under = toBoard(view, point)
  return { x: point.x - under.x * zoom, y: point.y - under.y * zoom, zoom }
}

/** What lies under the point stays there. */
export function zoomAt(view: View, point: Point, times: number): View {
  return zoomTo(view, point, view.zoom * times)
}

/** Two fingers: they hold the same two places of the board all the time. */
export function pinch(view: View, before: readonly [Point, Point], after: readonly [Point, Point]): View {
  const middle = ([a, b]: readonly [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const apart = ([a, b]: readonly [Point, Point]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  const [from, to] = [middle(before), middle(after)]
  return zoomAt(moveBy(view, to.x - from.x, to.y - from.y), to, apart(after) / apart(before))
}

/** Space the floating buttons need around the steps. */
export type Room = { top: number; right: number; bottom: number; left: number }

/** Everything in view, never larger than in reality. */
export function fit(box: Box, { width, height }: Size, room: Room): View {
  const wide = Math.max(1, width - room.left - room.right)
  const tall = Math.max(1, height - room.top - room.bottom)
  const zoom = clampZoom(Math.min(1, wide / box.width, tall / box.height))
  return {
    x: room.left + (wide - box.width * zoom) / 2 - box.x * zoom,
    y: room.top + (tall - box.height * zoom) / 2 - box.y * zoom,
    zoom,
  }
}

export function sees(view: View, box: Box, { width, height }: Size, room: Room) {
  const [start, end] = [toScreen(view, box), toScreen(view, { x: box.x + box.width, y: box.y + box.height })]
  return start.x >= room.left && start.y >= room.top && end.x <= width - room.right && end.y <= height - room.bottom
}

/** The view on its way to another one; the zoom changes evenly for the eye. */
export const between = (a: View, b: View, part: number): View => ({
  x: a.x + (b.x - a.x) * part,
  y: a.y + (b.y - a.y) * part,
  zoom: a.zoom + (b.zoom - a.zoom) * part,
})

type Wheel = { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean }
/** A mouse wheel zooms, two fingers on a touchpad move the board, and a pinch arrives as a wheel with Ctrl. */
export function wheel(view: View, { deltaX, deltaY, deltaMode, ctrlKey }: Wheel, point: Point): View {
  const notched = deltaMode !== 0 || (deltaX === 0 && Number.isInteger(deltaY) && Math.abs(deltaY) >= 60)
  if (!ctrlKey && !notched) return moveBy(view, -deltaX, -deltaY)
  const pixels = deltaMode === 0 ? deltaY : deltaY * 33
  const step = -Math.max(-WHEEL_NOTCH, Math.min(WHEEL_NOTCH, pixels)) * (WHEEL_STEP / WHEEL_NOTCH)
  return zoomTo(view, point, view.zoom + step)
}

/** Moves the view when there would be no space for the panel of a step: beside it, or on a narrow screen under it. */
export function beside(view: View, step: Box, size: Size, room: Room, panel: number, narrow: boolean): View {
  const { x, y } = toScreen(view, step)
  const [width, height] = [step.width * view.zoom, step.height * view.zoom]
  if (narrow) {
    const seen = x >= 0 && x + width <= size.width && y >= room.top && y + height <= size.height - panel
    return seen ? view : moveBy(view, (size.width - width) / 2 - x, room.top + 8 - y)
  }
  if (x + width + panel <= size.width || x - panel >= 0) return view
  return moveBy(view, Math.max(room.left / 4, size.width - panel - width) - x, 0)
}

/** Below this the texts on the steps cannot be read. */
const READABLE = 0.5
/** All the steps, or, when they would be too small to read, the place that matters now. */
export function look(box: Box, size: Size, room: Room, place: Point, least = READABLE): View {
  const whole = fit(box, size, room)
  if (whole.zoom >= least) return whole
  const zoom = 0.75
  return {
    x: room.left + (size.width - room.left - room.right) / 2 - place.x * zoom,
    y: room.top + (size.height - room.top - room.bottom) / 2 - place.y * zoom,
    zoom,
  }
}
