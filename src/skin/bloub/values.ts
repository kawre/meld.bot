import { DEFAULT_SHAPE, type ExpressionId, SHAPES, type ShapeId } from '@meowsora/bloub'
import type { Activity, Appearance } from '../contract'

// Przekład z języka aplikacji na bibliotekę. Bez DOM-u, więc nadaje się też dla telefonu.

/** Kolor oczu. */
export const PAPER = '#191621'
export const shapes = SHAPES.map(({ id }) => id)

export function dress({ shape, color, expression }: Appearance, activity: Activity) {
  return {
    shape: shapes.find((id) => id === shape) ?? (DEFAULT_SHAPE as ShapeId),
    color,
    expression: (activity === 'glance' ? 'excited' : expression) as ExpressionId,
  }
}
