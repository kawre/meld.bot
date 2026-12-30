import type { Feeling } from '../types'
import { memo, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { type AgentId, LEAD, useAgent } from '../lib/agents'
import { useFeeling } from '../lib/feelings'
import { skin } from '../skin'
import type { Activity, Appearance } from '../skin/contract'

const motion = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  motion.addEventListener('change', update)
  return () => motion.removeEventListener('change', update)
}
const reduced = () => motion.matches

export const useReducedMotion = () => useSyncExternalStore(subscribe, reduced, reduced)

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
  lead?: boolean
  busy?: boolean
  feeling?: Feeling
  glance?: 'button' | 'avatar' | 'off'
}

export function Face({ look, size, lead, busy, feeling, glance }: FaceProps) {
  const seat = useRef<HTMLSpanElement>(null)
  const figure = useGlance(seat, look, busy, glance)
  return (
    <span className="agent-face" ref={seat} aria-hidden="true" style={{ width: size, height: size }}>
      <skin.Figure {...figure} lead={lead} feeling={feeling} size={size} variant="flat" />
    </span>
  )
}

export const Avatar = memo(function Avatar({ agent = LEAD, ...props }: Omit<FaceProps, 'look' | 'feeling' | 'lead'> & { agent?: AgentId }) {
  return <Face lead={agent === LEAD} look={useAgent(agent)} feeling={useFeeling(agent)} {...props} />
})
