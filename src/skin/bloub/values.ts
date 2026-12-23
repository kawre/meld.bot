import { BODY_RADIUS, HALF_VIEWBOX, type BotShape, DEFAULT_EXPRESSION, DEFAULT_SHAPE, EXPRESSIONS, SHAPES } from '@meowsora/bloub'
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

// Sylwetki Bloub mają wspólny punkt obrotu, ale różne wymiary i środki obrysu.
// Obliczamy raz na kształt, dzięki czemu ruch oczu nie zmienia skali.
function avatarFit({ radii }: BotShape) {
  const axis = (project: (angle: number) => number) => {
    const points = radii.map((r, i) => r * project(2 * Math.PI * i / radii.length))
    const low = Math.min(...points)
    const high = Math.max(...points)
    return { center: (low + high) / 2, span: high - low }
  }
  const x = axis(Math.cos)
  const y = axis(Math.sin)
  // Najdłuższy bok zajmuje 82% pola. Przy asymetrii zostawiamy nieco więcej luzu.
  const fraction = 0.82 - 0.17 * Math.hypot(x.center, y.center)
  const unit = fraction / Math.max(x.span, y.span)
  const scale = 2 * HALF_VIEWBOX * unit / BODY_RADIUS
  return { x: -x.center * unit, y: -y.center * unit, scale }
}
export const fits = new Map(SHAPES.map((shape) => [shape.id, avatarFit(shape)]))

// Spokojnie przed siebie, zawsze tak samo: po minie oczy wracają dokładnie na swoje miejsce.
export const ahead = { yaw: 0, pitch: 4, mix: 1, spin: 0, wander: 0 }
// Patrzy na odpowiedź nad sobą. Kąt jest mały, żeby u trójkątnego Atlasa było widać oba oczy.
export const up = { yaw: 16, pitch: 16, mix: 1, spin: 0, wander: 0 }
