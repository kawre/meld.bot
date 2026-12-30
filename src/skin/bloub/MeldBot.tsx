import { HALF_VIEWBOX, SHAPES } from '@meowsora/bloub'
import { BloubBot, defineColor, defineShape, defineState, type ExpressionId, type RenderStatus } from '@meowsora/bloub-react'
import { useMemo, useState, type ReactElement } from 'react'
import type { FigureProps } from '../contract'
import { eyeInk } from './material'
import { dress, fits, FUR_SIDE, toward } from './values'

const bodies = new Map(SHAPES.map(({ id, radii }) => [id, defineShape({ name: id, radii })]))
/** Looks up to one side, then to the other, and an idea makes it hop. */
const ponder = defineState({
  name: 'ponder',
  duration: 4.8,
  enter: 0.35,
  posterAt: 1,
  pose(progress, p) {
    const across = p.bump(0.26, 0.36, 0.56, 0.64)
    const crouch = p.bump(0.62, 0.67, 0.68, 0.72) + 0.7 * p.bump(0.8, 0.84, 0.85, 0.92)
    const leap = p.bump(0.68, 0.755, 0.76, 0.83)
    const breath = p.wave(0, 3)
    p.aim({ yaw: -24 + 48 * across, pitch: 20 - 14 * crouch + 4 * breath, roll: -5 + 10 * across }, 0.95)
    p.move({
      x: -0.07 + 0.14 * across,
      y: -0.03 * breath - 0.26 * leap,
      turn: -9 + 18 * across + 6 * leap,
      squash: 0.02 * breath + 0.16 * crouch - 0.1 * leap,
    })
    p.blink({ at: 1.25, duration: 0.17 })
    p.blink({ at: 3.05, duration: 0.15 })
  },
})
const expressions: Record<string, ExpressionId> = {
  happy: 'smile',
  excited: 'smile',
  curious: 'curious',
  surprised: 'surprise',
  focused: 'focus',
  worried: 'concern',
  sad: 'concern',
}

export function MeldBot({ look, activity, size, failed, feeling, gaze, reducedMotion, fallback }: FigureProps & { fallback: ReactElement }) {
  const [status, setStatus] = useState<RenderStatus>()
  const { shape, color } = dress(look)
  const paint = useMemo(() => defineColor({ body: color as `#${string}`, eyes: eyeInk }), [color])
  const { x, y, scale } = fits.get(shape)!
  const working = activity === 'working'
  const glance = activity === 'glance'
  const expression = working ? expressions[feeling?.kind ?? ''] ?? 'focus' : failed ? 'concern' : glance ? 'smile' : 'natural'
  const view = gaze && toward(gaze)
  return (
    <div className="meld-companion">
      <BloubBot
        shape={bodies.get(shape)}
        material="plush"
        color={paint}
        size={Math.round(size * scale * FUR_SIDE / (2 * HALF_VIEWBOX))}
        state={working ? ponder : 'idle'}
        expression={expression}
        view={view && { yaw: view.yaw, pitch: view.pitch }}
        paused={reducedMotion}
        onRenderStatus={setStatus}
        style={{ visibility: status === 'ready' ? 'visible' : 'hidden', transform: `translate(${x * size}px, ${y * size}px)` }}
      />
      {status !== 'ready' && fallback}
    </div>
  )
}
