import { BloubBot, type GazeScript } from '@meowsora/bloub'
import { PlushBot } from '@meowsora/bloub/plush'
import { ArrowUpLeft } from 'lucide-react'
import { memo, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react'
import { type Agent, type AgentId, useAgent } from '../lib/agents'
import { Drops } from './Drops'

const motion = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  motion.addEventListener('change', update)
  return () => motion.removeEventListener('change', update)
}
const reduced = () => motion.matches

export const useReducedMotion = () => useSyncExternalStore(subscribe, reduced)

/**
 * Postać stoi, dopóki nie najedzie na nią kursor: wtedy podskakuje i ożywa.
 * Mały awatar w przycisku reaguje na cały przycisk.
 */
export function useHover(seat: RefObject<HTMLElement | null>, enabled = true) {
  const still = useReducedMotion()
  const [hovered, setHovered] = useState(false)
  const [joy, setJoy] = useState(false)
  useEffect(() => {
    if (still || !enabled) return
    const area = seat.current!.closest('button') ?? seat.current!
    let timer: ReturnType<typeof setTimeout>
    const enter = () => {
      clearTimeout(timer)
      setHovered(true)
      setJoy(true)
      timer = setTimeout(() => setJoy(false), 1200)
    }
    const leave = () => setHovered(false)
    area.addEventListener('pointerenter', enter)
    area.addEventListener('pointerleave', leave)
    return () => {
      clearTimeout(timer)
      area.removeEventListener('pointerenter', enter)
      area.removeEventListener('pointerleave', leave)
      setHovered(false)
      setJoy(false)
    }
  }, [seat, still, enabled])
  return { hovered, joy }
}

// Spokojnie przed siebie; oczy ruszają się tylko u ożywionej postaci.
const ahead: GazeScript = () => ({ yaw: 0, pitch: 4, mix: 1, spin: 0, wander: 0.22 })

type FaceProps = {
  look: Pick<Agent, 'shape' | 'color' | 'expression'>
  size: number
  busy?: boolean
  plush?: boolean
}

export function Face({ look: { shape, color, expression }, size, busy, plush }: FaceProps) {
  const seat = useRef<HTMLSpanElement>(null)
  const { hovered, joy } = useHover(seat, !busy)
  const face = { shape, color, size, fps: 30, initialPhase: 1, paused: !hovered }
  return (
    <span className="agent-face" ref={seat} data-working={busy} data-plush={plush} data-joy={joy} aria-hidden="true" style={plush ? undefined : { width: size, height: size }}>
      {plush ? (
        <PlushBot {...face} expression={expression} eyeScale={1.2} state={joy ? 'wink' : 'idle'} />
      ) : busy ? (
        <Drops color={color} />
      ) : (
        <BloubBot {...face} expression={joy ? 'excited' : expression} paper="#191621" gaze={ahead} />
      )}
    </span>
  )
}

export const Avatar = memo(function Avatar({ agent, ...props }: Omit<FaceProps, 'look'> & { agent?: AgentId }) {
  return <Face look={useAgent(agent)} {...props} />
})

/** Pusta rozmowa: sam agent i podpowiedzi. */
export function Welcome({ agent, insert }: { agent: AgentId; insert(text: string): void }) {
  const { name, role, color, prompts } = useAgent(agent)
  return (
    <div className="welcome">
      <section className="hero" aria-labelledby="hero-title" style={{ '--tint': color } as CSSProperties}>
        <Avatar key={agent} agent={agent} size={208} plush />
        <h1 id="hero-title">{name}</h1>
        <p>{role}</p>
        <div className="starters" role="group" aria-label={`Podpowiedzi · ${name}`}>
          {prompts.map(([title, text]) => (
            <button type="button" key={title} onClick={() => insert(text)}>
              <ArrowUpLeft size={15} />{title}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
