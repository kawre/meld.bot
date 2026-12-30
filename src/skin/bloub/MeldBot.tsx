import { HALF_VIEWBOX, SHAPES } from '@meowsora/bloub'
import { BloubBot, defineColor, defineShape, type ExpressionId, type RenderStatus } from '@meowsora/bloub-react'
import { useMemo, useState, type ReactElement } from 'react'
import type { FigureProps } from '../contract'
import { eyeInk } from './material'
import { dress, fits, FUR_SIDE, toward } from './values'

const bodies = new Map(SHAPES.map(({ id, radii }) => [id, defineShape({ name: id, radii })]))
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
        state={working ? 'think' : 'idle'}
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
