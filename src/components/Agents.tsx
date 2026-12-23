import { ArrowUpLeft } from 'lucide-react'
import { memo, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { skin } from '../skin'
import type { Activity, Appearance } from '../skin/contract'

const motion = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  motion.addEventListener('change', update)
  return () => motion.removeEventListener('change', update)
}
const reduced = () => motion.matches

export const useReducedMotion = () => useSyncExternalStore(subscribe, reduced)

/**
 * Losowa mina trwa tylko podczas najechania.
 * Mały awatar w przycisku reaguje na cały przycisk.
 */
export function useGlance(seat: RefObject<HTMLElement | null>, look: Appearance, busy = false, glance: FaceProps['glance'] = 'button') {
  const own = look.expression
  const [face, setFace] = useState<string | null>(null)
  const last = useRef(own)
  useEffect(() => {
    if (busy || glance === 'off') return
    const node = seat.current!
    const area = glance === 'avatar' ? node : node.closest('button') ?? node
    const leave = () => setFace(null)
    const enter = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      // Dwa najechania z rzędu nie dają tej samej miny, a własna nie wyglądałaby na reakcję.
      const others = skin.glances.filter((id) => id !== own && id !== last.current)
      last.current = others[Math.floor(Math.random() * others.length)] ?? own
      setFace(last.current)
    }
    area.addEventListener('pointerenter', enter)
    area.addEventListener('pointerleave', leave)
    area.addEventListener('pointercancel', leave)
    window.addEventListener('blur', leave)
    return () => {
      area.removeEventListener('pointerleave', leave)
      area.removeEventListener('pointercancel', leave)
      window.removeEventListener('blur', leave)
      area.removeEventListener('pointerenter', enter)
      setFace(null)
    }
  }, [seat, own, busy, glance])
  const activity: Activity = busy ? 'working' : face ? 'glance' : 'idle'
  return { look: face ? { ...look, expression: face } : look, activity }
}

type FaceProps = {
  look: Appearance
  size: number
  busy?: boolean
  glance?: 'button' | 'avatar' | 'off'
  /** Duża postać; jej pole wyznacza styl ekranu. */
  plush?: boolean
}

export function Face({ look, size, busy, plush, glance }: FaceProps) {
  const seat = useRef<HTMLSpanElement>(null)
  const figure = useGlance(seat, look, busy, glance)
  const variant = plush ? 'large' : 'flat'
  return (
    <span className="agent-face" ref={seat} data-variant={variant} aria-hidden="true" style={plush ? undefined : { width: size, height: size }}>
      <skin.Figure {...figure} size={size} variant={variant} />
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
