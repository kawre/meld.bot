import { BloubBot, type BotLayerContext } from '@meowsora/bloub'
import { PlushBot } from '@meowsora/bloub/plush'
import type { CSSProperties } from 'react'
import type { FigureProps, Skin } from '../contract'
import './bloub.css'
import { Drops } from './Drops'
import { ahead, dress, fits, glances, PAPER, shapes, up } from './values'

const styles = new Map([...fits].map(([shape, { x, y, scale }]) => [
  shape,
  { '--avatar-fit': `translate(${100 * x}%, ${100 * y}%) scale(${scale})` } as CSSProperties,
]))

// On a light background the Bloub mask leaves a thin edge in the color of the eyes.
// As on the phone, we draw the Bloub eyes directly on the silhouette.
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

const lookAhead = () => ahead
const lookUp = () => up

function Figure({ look, variant, activity, feeling, size }: FigureProps) {
  const working = activity === 'working'
  const face = { ...dress(look), size, initialPhase: 1, paused: true }
  if (variant === 'large') return <PlushBot {...face} fps={30} eyeScale={1.2} />
  if (variant === 'flat') {
    if (working) return <Drops color={look.color} feeling={feeling} inFace />
    return <BloubBot {...face} className="bloub-flat" style={styles.get(face.shape)} fps={30} layer={flatLayer} gaze={lookAhead} />
  }
  // The character and drops are together here, because they flow into each other.
  return (
    <div className="bloub-companion" data-working={working} style={{ '--agent': look.color } as CSSProperties}>
      <div className="bloub-body" style={styles.get(face.shape)}>
        <BloubBot {...face} layer={flatLayer} gaze={lookUp} />
      </div>
      <Drops color={look.color} working={working} feeling={feeling} />
    </div>
  )
}

export const bloub: Skin = { shapes, newShape: 'droplet', glances, Figure, Working: Drops }
