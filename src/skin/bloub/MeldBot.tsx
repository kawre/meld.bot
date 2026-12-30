import { BloubBot, defineColor, type ExpressionId, type RenderStatus } from '@meowsora/bloub-react'
import { useState, type ReactElement } from 'react'
import type { FigureProps } from '../contract'
import { eyeInk } from './material'
import portrait from './meldbot.png'
import { toward } from './values'

const lavender = defineColor({ body: '#B49AFF', eyes: eyeInk })
const expressions: Record<string, ExpressionId> = {
  happy: 'smile',
  excited: 'smile',
  curious: 'curious',
  surprised: 'surprise',
  focused: 'focus',
  worried: 'concern',
  sad: 'concern',
}

export function MeldBot({ variant, activity, size, failed, feeling, gaze, reducedMotion, fallback }: FigureProps & { fallback: ReactElement }) {
  const [status, setStatus] = useState<RenderStatus>()
  const working = activity === 'working'
  const glance = activity === 'glance'
  if (variant === 'flat') {
    if (working) return fallback
    return <img className="meld-portrait" data-glance={glance} src={portrait} alt="" draggable={false} />
  }

  const expression = working ? expressions[feeling?.kind ?? ''] ?? 'focus' : failed ? 'concern' : glance ? 'smile' : 'natural'
  const view = gaze && toward(gaze)
  return (
    <div className="meld-companion">
      <BloubBot
        shape="ghost"
        material="plush"
        color={lavender}
        size={Math.round(size * 1.25)}
        state={working ? 'think' : 'idle'}
        expression={expression}
        view={view && { yaw: view.yaw, pitch: view.pitch }}
        paused={reducedMotion}
        onRenderStatus={setStatus}
        style={{ visibility: status === 'ready' ? 'visible' : 'hidden' }}
      />
      {status !== 'ready' && fallback}
    </div>
  )
}
