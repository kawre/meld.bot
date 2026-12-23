import { BloubBot, type BotLayerContext, type GazeScript } from '@meowsora/bloub'
import { PlushBot } from '@meowsora/bloub/plush'
import type { CSSProperties } from 'react'
import type { FigureProps, Skin } from '../contract'
import './bloub.css'
import { Drops } from './Drops'
import { dress, glances, PAPER, shapes } from './values'

// Spokojnie przed siebie, zawsze tak samo: po minie oczy wracają dokładnie na swoje miejsce.
const ahead: GazeScript = () => ({ yaw: 0, pitch: 4, mix: 1, spin: 0, wander: 0 })
// Patrzy na odpowiedź nad sobą. Kąt jest mały, żeby u trójkątnego Atlasa było widać oba oczy.
const up: GazeScript = () => ({ yaw: 16, pitch: 16, mix: 1, spin: 0, wander: 0 })

// Maska Bloub zostawia na jasnym tle cienki brzeg w kolorze oczu.
// Tak jak na telefonie rysujemy oczy Bloub bezpośrednio na sylwetce.
function flatLayer({ frame, ink }: BotLayerContext) {
  const { bodyPath, bodyAlpha, eyes } = frame()
  return (
    <g opacity={bodyAlpha}>
      <path d={bodyPath} fill={ink()} />
      {eyes.map(({ side, matrix, alpha, d }) => (
        <path key={side} d={d} transform={matrix} opacity={alpha} fill={PAPER} />
      ))}
    </g>
  )
}

function Figure({ look, variant, activity, size }: FigureProps) {
  const working = activity === 'working'
  const face = { ...dress(look), size, initialPhase: 1, paused: true }
  if (variant === 'large') return <PlushBot {...face} fps={30} eyeScale={1.2} />
  if (variant === 'flat') {
    if (working) return <Drops color={look.color} inFace />
    return <BloubBot {...face} className="bloub-flat" fps={30} layer={flatLayer} gaze={ahead} />
  }
  // Postać i krople są tu razem, bo płynnie przechodzą w siebie.
  return (
    <div className="bloub-companion" data-working={working} style={{ '--agent': look.color } as CSSProperties}>
      <div className="bloub-body">
        <BloubBot {...face} layer={flatLayer} gaze={up} />
      </div>
      <Drops color={look.color} working={working} />
    </div>
  )
}

export const bloub: Skin = { shapes, newShape: 'droplet', glances, Figure, Working: Drops }
