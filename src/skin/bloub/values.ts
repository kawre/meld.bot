import { BODY_RADIUS, HALF_VIEWBOX, type BotShape, DEFAULT_EXPRESSION, DEFAULT_SHAPE, EXPRESSIONS, SHAPES } from '@meowsora/bloub'
import type { Appearance, Direction } from '../contract'

// Translates from the app's language to the library's. No DOM, so it works for the phone too.

/** Eye color. */
export const PAPER = '#191621'
const presets = SHAPES.map(({ id }) => id)
export const shapes = [...presets, 'blossom']
const blossom = 'M 78 32 A 35 35 0 0 1 32 78 35 35 0 0 1 -32 78 35 35 0 0 1 -78 32 35 35 0 0 1 -78 -32 35 35 0 0 1 -32 -78 35 35 0 0 1 32 -78 35 35 0 0 1 78 -32 35 35 0 0 1 78 32 Z'
export const glances = EXPRESSIONS.map(({ id }) => id)

export const dress = ({ shape, color, expression }: Appearance) => ({
  outline: shape === 'blossom' ? blossom : undefined,
  shape: presets.find((id) => id === shape) ?? DEFAULT_SHAPE,
  color,
  expression: glances.find((id) => id === expression) ?? DEFAULT_EXPRESSION,
})

// Bloub silhouettes share a pivot point but differ in size and outline center.
// Computed once per shape, so eye movement does not change the scale.
function avatarFit({ radii }: BotShape) {
  const axis = (project: (angle: number) => number) => {
    const points = radii.map((r, i) => r * project(2 * Math.PI * i / radii.length))
    const low = Math.min(...points)
    const high = Math.max(...points)
    return { center: (low + high) / 2, span: high - low }
  }
  const x = axis(Math.cos)
  const y = axis(Math.sin)
  // The longest side takes 82% of the box. Asymmetric shapes get slightly more room.
  const fraction = 0.82 - 0.17 * Math.hypot(x.center, y.center)
  const unit = fraction / Math.max(x.span, y.span)
  const scale = 2 * HALF_VIEWBOX * unit / BODY_RADIUS
  return { x: -x.center * unit, y: -y.center * unit, scale }
}
export const fits = new Map(SHAPES.map((shape) => [shape.id, avatarFit(shape)]))

/** How far apart the drops are and how high they jump; 1 is usual work. Each feeling also has a gesture of its own. */
export const moods: Record<string, { reach: number; leap: number }> = {
  happy: { reach: 1, leap: 1.45 },
  excited: { reach: 1.15, leap: 1.8 },
  curious: { reach: 0.95, leap: 0.8 },
  surprised: { reach: 1.35, leap: 0.3 },
  focused: { reach: 0.68, leap: 0.5 },
  worried: { reach: 0.72, leap: 0.25 },
  sad: { reach: 0.85, leap: 0.3 },
}
export const calm = { reach: 1, leap: 1 }

// Calmly straight ahead, always the same: after an expression the eyes return exactly to their place.
export const ahead = { yaw: 0, pitch: 4, mix: 1, spin: 0, wander: 0 }
// Looks at the reply above it. The angle is small, so that both eyes of the triangular Atlas stay visible.
export const up = { yaw: 16, pitch: 16, mix: 1, spin: 0, wander: 0 }
/** The angles at which both eyes of every shape stay visible. */
export const toward = ({ x, y }: Direction) => ({ yaw: 24 * x, pitch: y > 0 ? -22 * y : -14 * y, mix: 1, spin: 0, wander: 0 })
