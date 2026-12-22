import { ArrowUpLeft } from 'lucide-react'
import { memo, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { skin } from '../skin'
import type { Appearance } from '../skin/contract'

const motion = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  motion.addEventListener('change', update)
  return () => motion.removeEventListener('change', update)
}
const reduced = () => motion.matches

export const useReducedMotion = () => useSyncExternalStore(subscribe, reduced)

/**
 * Postać stoi, a po najechaniu na chwilę zmienia wyraz oczu i wraca do swojego.
 * Mały awatar w przycisku reaguje na cały przycisk.
 */
export function useGlance(seat: RefObject<HTMLElement | null>, enabled = true) {
  const [glad, setGlad] = useState(false)
  useEffect(() => {
    if (!enabled) return
    const area = seat.current!.closest('button') ?? seat.current!
    let timer: ReturnType<typeof setTimeout>
    const enter = () => {
      clearTimeout(timer)
      setGlad(true)
      timer = setTimeout(() => setGlad(false), 1100)
    }
    area.addEventListener('pointerenter', enter)
    return () => {
      clearTimeout(timer)
      area.removeEventListener('pointerenter', enter)
      setGlad(false)
    }
  }, [seat, enabled])
  return glad
}

type FaceProps = {
  look: Appearance
  size: number
  busy?: boolean
  /** Duża postać; jej pole wyznacza styl ekranu. */
  plush?: boolean
}

export function Face({ look, size, busy, plush }: FaceProps) {
  const seat = useRef<HTMLSpanElement>(null)
  const glad = useGlance(seat, !busy)
  const variant = plush ? 'large' : 'flat'
  return (
    <span className="agent-face" ref={seat} data-variant={variant} aria-hidden="true" style={plush ? undefined : { width: size, height: size }}>
      <skin.Figure look={look} size={size} variant={variant} activity={busy ? 'working' : glad ? 'glance' : 'idle'} />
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
