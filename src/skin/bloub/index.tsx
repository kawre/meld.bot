import { BloubBot, BODY_RADIUS, HALF_VIEWBOX, SHAPES, type BotShape, type BotLayerContext, type GazeScript } from '@meowsora/bloub'
import { PlushBot } from '@meowsora/bloub/plush'
import type { CSSProperties } from 'react'
import type { FigureProps, Skin } from '../contract'
import './bloub.css'
import { Drops } from './Drops'
import { dress, glances, PAPER, shapes } from './values'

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
  return { '--avatar-fit': `translate(${-100 * x.center * unit}%, ${-100 * y.center * unit}%) scale(${scale})` } as CSSProperties
}
const fits = new Map(SHAPES.map((shape) => [shape.id, avatarFit(shape)]))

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
    return <BloubBot {...face} className="bloub-flat" style={fits.get(face.shape)} fps={30} layer={flatLayer} gaze={ahead} />
  }
  // Postać i krople są tu razem, bo płynnie przechodzą w siebie.
  return (
    <div className="bloub-companion" data-working={working} style={{ '--agent': look.color } as CSSProperties}>
      <div className="bloub-body" style={fits.get(face.shape)}>
        <BloubBot {...face} layer={flatLayer} gaze={up} />
      </div>
      <Drops color={look.color} working={working} />
    </div>
  )
}

export const bloub: Skin = { shapes, newShape: 'droplet', glances, Figure, Working: Drops }
