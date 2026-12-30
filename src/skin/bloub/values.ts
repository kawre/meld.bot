import { BODY_RADIUS, HALF_VIEWBOX, type BotShape, DEFAULT_EXPRESSION, DEFAULT_SHAPE, EXPRESSIONS, SHAPES } from '@meowsora/bloub'
import { faces } from '../../../core/appearance.js'
import type { Appearance, Direction, Skin } from '../contract'

// Translates from the app's language to the library's. No DOM, so it works for the phone too.

/** Eye color. */
export const PAPER = '#191621'
export const styles = [
  { id: 'plush', name: 'Fur' },
  { id: 'jelly', name: 'Glass' },
  { id: 'flat', name: 'Smooth' },
] as const satisfies Skin['styles']
export type Style = (typeof styles)[number]['id']
export const shapes = SHAPES.map(({ id }) => id)
export const glances = EXPRESSIONS.map(({ id }) => id)

export const styleOf = ({ style }: Pick<Appearance, 'style'>): Style => styles.find(({ id }) => id === style)?.id ?? 'plush'

export const dress = ({ style, shape, color, expression }: Appearance) => ({
  shape: shapes.find((id) => id === shape) ?? DEFAULT_SHAPE,
  color,
  expression: styleOf({ style }) === 'plush' && expression === faces.meldbot.expression ? 'neutral' : glances.find((id) => id === expression) ?? DEFAULT_EXPRESSION,
})

/** Side of a fur texture, in the units of the character's drawing. */
export const FUR_SIDE = 305

const LARGEST_OPTICAL_SIDE = 0.7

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
  const wedge = Math.sin(2 * Math.PI / radii.length) / 2
  const area = radii.reduce((sum, r, i) => sum + r * radii[(i + 1) % radii.length] * wedge, 0)
  const unit = Math.min(fraction / Math.max(x.span, y.span), LARGEST_OPTICAL_SIDE / Math.sqrt(area))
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
