import { DEFAULT_EXPRESSION, DEFAULT_SHAPE, EXPRESSIONS, SHAPES } from '@meowsora/bloub'
import type { Appearance } from '../contract'

// Przekład z języka aplikacji na bibliotekę. Bez DOM-u, więc nadaje się też dla telefonu.

/** Kolor oczu. */
export const PAPER = '#191621'
export const shapes = SHAPES.map(({ id }) => id)
export const glances = EXPRESSIONS.map(({ id }) => id)

export const dress = ({ shape, color, expression }: Appearance) => ({
  shape: shapes.find((id) => id === shape) ?? DEFAULT_SHAPE,
  color,
  expression: glances.find((id) => id === expression) ?? DEFAULT_EXPRESSION,
})
