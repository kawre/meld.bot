import { BloubBot, EXPRESSIONS, type ExpressionId, type GazeScript } from '@meowsora/bloub'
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
 * Postać stoi, a po najechaniu na chwilę robi losową minę i wraca do swojej.
 * Mały awatar w przycisku reaguje na cały przycisk.
 */
export function useGlance(seat: RefObject<HTMLElement | null>, own: ExpressionId, enabled = true) {
  const [face, setFace] = useState<ExpressionId | null>(null)
  const last = useRef<ExpressionId>(own)
  useEffect(() => {
    if (!enabled) return
    const area = seat.current!.closest('button') ?? seat.current!
    let timer: ReturnType<typeof setTimeout>
    const enter = () => {
      clearTimeout(timer)
      // Dwa najechania z rzędu nie dają tej samej miny, a własna nie wyglądałaby na reakcję.
      const others = EXPRESSIONS.filter(({ id }) => id !== own && id !== last.current)
      last.current = others[Math.floor(Math.random() * others.length)].id
      setFace(last.current)
      timer = setTimeout(() => setFace(null), 1100)
    }
    area.addEventListener('pointerenter', enter)
    return () => {
      clearTimeout(timer)
      area.removeEventListener('pointerenter', enter)
      setFace(null)
    }
  }, [seat, own, enabled])
  return face ?? own
}

// Spokojnie przed siebie, zawsze tak samo: po minie oczy wracają dokładnie na swoje miejsce.
const ahead: GazeScript = () => ({ yaw: 0, pitch: 4, mix: 1, spin: 0, wander: 0 })

type FaceProps = {
  look: Pick<Agent, 'shape' | 'color' | 'expression'>
  size: number
  busy?: boolean
  plush?: boolean
}

export function Face({ look: { shape, color, expression }, size, busy, plush }: FaceProps) {
  const seat = useRef<HTMLSpanElement>(null)
  const face = {
    shape, color, size, expression: useGlance(seat, expression, !busy), fps: 30, initialPhase: 1, paused: true,
  }
  return (
    <span className="agent-face" ref={seat} data-working={busy} data-plush={plush} aria-hidden="true" style={plush ? undefined : { width: size, height: size }}>
      {plush ? (
        <PlushBot {...face} eyeScale={1.2} />
      ) : busy ? (
        <Drops color={color} />
      ) : (
        <BloubBot {...face} paper="#191621" gaze={ahead} />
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
