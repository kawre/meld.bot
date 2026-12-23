import { memo, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react'
import { t } from '../i18n'
import { type AgentId, useAgent } from '../lib/agents'
import { useAttention } from '../lib/attention'
import { useFeeling } from '../lib/feelings'
import { skin } from '../skin'
import type { Activity, Appearance } from '../skin/contract'
import { Button } from '../ui/Button'

const motion = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  motion.addEventListener('change', update)
  return () => motion.removeEventListener('change', update)
}
const reduced = () => motion.matches

export const useReducedMotion = () => useSyncExternalStore(subscribe, reduced)

/**
 * A random expression lasts only while hovering.
 * A small avatar in a button reacts to the whole button.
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
      // Two hovers in a row never give the same expression, and its own would not look like a reaction.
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
  feeling?: string
  glance?: 'button' | 'avatar' | 'off'
  /** A large character; the screen's style sets its box. */
  plush?: boolean
}

export function Face({ look, size, busy, feeling, plush, glance }: FaceProps) {
  const seat = useRef<HTMLSpanElement>(null)
  const figure = useGlance(seat, look, busy, glance)
  const gaze = useAttention(seat, plush === true)
  const variant = plush ? 'large' : 'flat'
  return (
    <span className="agent-face" ref={seat} data-variant={variant} aria-hidden="true" style={plush ? undefined : { width: size, height: size }}>
      <skin.Figure {...figure} feeling={feeling} gaze={gaze} size={size} variant={variant} />
    </span>
  )
}

export const Avatar = memo(function Avatar({ agent, ...props }: Omit<FaceProps, 'look' | 'feeling'> & { agent?: AgentId }) {
  return <Face look={useAgent(agent)} feeling={useFeeling(agent)} {...props} />
})

/** An empty chat: just the agent and suggestions. */
export function Welcome({ agent, insert }: { agent: AgentId; insert(text: string): void }) {
  const { name, role, color, prompts } = useAgent(agent)
  return (
    <div className="welcome">
      <section className="hero" aria-labelledby="hero-title" style={{ '--tint': color } as CSSProperties}>
        <Avatar key={agent} agent={agent} size={208} plush />
        <h1 id="hero-title">{name}</h1>
        <p>{role}</p>
        <div className="starters" role="group" aria-label={t('Suggestions · {name}', { name })}>
          {prompts.map(([title, text]) => (
            <Button key={title} kind="raised" size="small" icon="insert" label={title} onPress={() => insert(text)} />
          ))}
        </div>
      </section>
    </div>
  )
}
