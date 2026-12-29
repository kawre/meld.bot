import { layout, SIZE } from '../../../core/flow.js'
import type { FlowLink, FlowStep, Workflow } from '../../types.ts'

export type Point = { x: number; y: number }
export type Box = Point & { width: number; height: number }
/** A Bezier curve: the ends and the two points it bends towards. */
export type Curve = readonly [Point, Point, Point, Point]

/** How far above and below the middle the ways out of a check are. */
const WAY = 18
const round = (value: number) => Math.round(value * 10) / 10

/** Where a link leaves a step. */
export const outOf = (step: Point, when?: FlowLink['when']): Point =>
  ({ x: step.x + SIZE.width, y: step.y + SIZE.height / 2 + (when === 'yes' ? -WAY : when === 'no' ? WAY : 0) })
/** Where links come into a step. */
export const into = (step: Point): Point => ({ x: step.x, y: step.y + SIZE.height / 2 })
export const middleOf = (step: Point): Point => ({ x: step.x + SIZE.width / 2, y: step.y + SIZE.height / 2 })

/** A link leaves to the right and arrives from the left, also when the next step stands behind. */
export function linkCurve(from: Point, to: Point): Curve {
  const away = to.x - from.x
  const bend = away >= 0 ? Math.max(28, away / 2) : Math.min(160, 60 - away / 3)
  return [from, { x: from.x + bend, y: from.y }, { x: to.x - bend, y: to.y }, to]
}

export function along([a, b, c, d]: Curve, part: number): Point {
  const left = 1 - part
  const mix = (axis: 'x' | 'y') => left ** 3 * a[axis] + 3 * left ** 2 * part * b[axis] + 3 * left * part ** 2 * c[axis] + part ** 3 * d[axis]
  return { x: mix('x'), y: mix('y') }
}

const segment = ([, b, c, d]: Curve) =>
  `C${round(b.x)} ${round(b.y)} ${round(c.x)} ${round(c.y)} ${round(d.x)} ${round(d.y)}`

export function linkRoutes(flow: Workflow): Map<FlowLink, Point[]> | undefined {
  const { moves, routes } = layout(flow)
  return moves.length ? undefined : routes
}

export function linkPath(from: Point, to: Point, via: Point[] = []) {
  let path = `M${round(from.x)} ${round(from.y)}`
  for (const slot of via) {
    path += segment(linkCurve(from, into(slot)))
    from = outOf(slot)
    path += `H${from.x}`
  }
  return path + segment(linkCurve(from, to))
}

export const linkId = ({ from, to, when }: FlowLink) => `${from}>${to}>${when ?? ''}`

/** The smallest box with all the steps. */
export function boundsOf(steps: readonly Point[]): Box {
  const xs = steps.map(({ x }) => x)
  const ys = steps.map(({ y }) => y)
  const [x, y] = steps.length > 0 ? [Math.min(...xs), Math.min(...ys)] : [0, 0]
  return { x, y, width: Math.max(x, ...xs) - x + SIZE.width, height: Math.max(y, ...ys) - y + SIZE.height }
}

/** The step under a point; `room` makes it easier to hit. The one drawn last lies on top. */
export const stepAt = (steps: readonly FlowStep[], { x, y }: Point, room = 0) =>
  steps.findLast((step) => x >= step.x - room && x <= step.x + SIZE.width + room && y >= step.y - room && y <= step.y + SIZE.height + room)

/** The way a new link from this step can take, or null when there is none left. */
export function freeWay({ links }: Workflow, { id, kind }: FlowStep): { when?: 'yes' | 'no' } | null {
  if (kind === 'end') return null
  if (kind !== 'check') return {}
  const when = (['yes', 'no'] as const).find((way) => !links.some((link) => link.from === id && link.when === way))
  return when ? { when } : null
}
