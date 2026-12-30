import { BloubBot, type BotLayerContext } from '@meowsora/bloub'
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'
import type { Direction, FigureProps, Skin } from '../contract'
import './bloub.css'
import { Drops } from './Drops'
import { jellyLayer } from './jelly'
import { MeldBot } from './MeldBot'
import { plushLayers } from './plush'
import { ahead, dress, fits, glances, PAPER, shapes, styleOf, styles, toward, up } from './values'

const seats = new Map([...fits].map(([shape, { x, y, scale }]) => [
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

/** A turn of the head, in seconds. */
const TURN = 0.28
const still = matchMedia('(prefers-reduced-motion: reduce)')

/** Turns the head smoothly, also when the direction changes halfway. A resting character draws nothing, so it wakes up for the turn. */
function useHead(gaze?: Direction) {
  const { x, y } = gaze ?? {}
  const last = useRef(up)
  const script = useMemo(() => {
    const to = x === undefined || y === undefined ? up : toward({ x, y })
    let from: typeof up | undefined
    return (time: number) => {
      from ??= last.current
      const left = still.matches ? 0 : (1 - Math.min(1, time / TURN)) ** 3
      return (last.current = { ...to, yaw: to.yaw + (from.yaw - to.yaw) * left, pitch: to.pitch + (from.pitch - to.pitch) * left })
    }
  }, [x, y])
  const [resting, setResting] = useState(() => script)
  useEffect(() => {
    const timer = setTimeout(() => setResting(() => script), 1000 * TURN + 200)
    return () => clearTimeout(timer)
  }, [script])
  return { gaze: script, paused: resting === script }
}

export type Layer = (context: BotLayerContext) => React.ReactElement

function Figure(props: FigureProps) {
  const { look, variant, activity, feeling, gaze, size } = props
  const head = useHead(gaze)
  const working = activity === 'working'
  const face = { ...dress(look), size, initialPhase: 1, paused: true }
  const style = styleOf(look)
  const layer = style === 'plush' ? plushLayers.get(face.shape) : style === 'jelly' ? jellyLayer : flatLayer
  if (variant === 'flat') {
    if (working) return <Drops color={look.color} feeling={feeling} inFace />
    return <BloubBot {...face} className="bloub-flat" style={seats.get(face.shape)} fps={30} layer={layer} gaze={lookAhead} />
  }
  // The character and drops are together here, because they flow into each other.
  const figure = (
    <div className="bloub-companion" data-working={working} style={{ '--agent': look.color } as CSSProperties}>
      <div className="bloub-body" style={seats.get(face.shape)}>
        <BloubBot {...face} layer={layer} {...head} />
      </div>
      <Drops color={look.color} working={working} feeling={feeling} />
    </div>
  )
  return style === 'plush' ? <MeldBot {...props} fallback={figure} /> : figure
}

export const bloub: Skin = { styles, shapes, newShape: 'droplet', glances, Figure, Working: Drops }
