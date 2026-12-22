import { BloubBot, type GazeScript } from '@meowsora/bloub'
import { memo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { useReducedMotion } from './Agents'

type Aim = 'answer' | 'input' | 'prompt'
type Props = {
  agent: AgentId
  aim: Aim
  working: boolean
  success: boolean
  input: RefObject<HTMLTextAreaElement | null>
  target: RefObject<HTMLDivElement | null>
}

// Bloub rzutuje oczy na powierzchnię postaci. Ograniczamy kąt, żeby nawet
// przy wąskim wierzchołku Atlasa oba oczy były widoczne.
const staticGaze: Record<Aim, GazeScript> = {
  answer: () => ({ yaw: 16, pitch: 16, mix: 1, spin: 0, wander: 0 }),
  input: () => ({ yaw: 9, pitch: -18, mix: 1, spin: 0, wander: 0 }),
  prompt: () => ({ yaw: 23, pitch: 9, mix: 1, spin: 0, wander: 0 }),
}

export function createGaze() {
  let yaw = 14
  let pitch = 20
  let fromYaw = yaw
  let fromPitch = pitch
  let toYaw = yaw
  let toPitch = pitch
  let start = 0
  let clock = 0

  const sample: GazeScript = (time) => {
    clock = time
    const t = Math.min(1, Math.max(0, (time - start) / 0.28))
    const ease = 1 - (1 - t) ** 3 * (1 - 2 * t)
    yaw = fromYaw + (toYaw - fromYaw) * ease
    pitch = fromPitch + (toPitch - fromPitch) * ease
    return { yaw, pitch, mix: 1, spin: 0, wander: 0.22 }
  }

  return {
    sample,
    look(x: number, y: number) {
      if (Math.abs(toYaw - x) + Math.abs(toPitch - y) < 0.6) return
      fromYaw = yaw
      fromPitch = pitch
      toYaw = x
      toPitch = y
      start = clock
    },
  }
}

// Radosna przerwa tylko przy widocznej, zakończonej odpowiedzi.
// Losowe odstępy unikają ciągłego powtarzania gestu przy czytaniu.
export function useIdleJoy(seat: RefObject<HTMLElement | null>, idle: boolean) {
  const [joy, setJoy] = useState<'excited' | 'wink' | null>(null)
  useEffect(() => {
    if (!idle) return
    let visible = false
    let timer: ReturnType<typeof setTimeout>
    const schedule = (first: boolean) => {
      clearTimeout(timer)
      setJoy(null)
      if (!visible || document.hidden) return
      const delay = first ? 9000 + Math.random() * 7000 : 28000 + Math.random() * 24000
      timer = setTimeout(() => {
        setJoy('excited')
        timer = setTimeout(() => {
          setJoy('wink')
          timer = setTimeout(() => schedule(false), 690)
        }, 560)
      }, delay)
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.8
      schedule(true)
    }, { threshold: 0.8 })
    observer.observe(seat.current!)
    const reset = () => schedule(true)
    document.addEventListener('visibilitychange', reset)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener('visibilitychange', reset)
      setJoy(null)
    }
  }, [idle, seat])
  return idle ? joy : null
}

/** Jedna postać na wątek. Przełączenie fazy nie restartuje jej zegara ani spojrzenia. */
export const Companion = memo(function Companion({ agent, aim, working, success, input, target }: Props) {
  const { shape, color, expression } = useAgent(agent)
  const still = useReducedMotion()
  const seat = useRef<HTMLDivElement>(null)
  const [gaze] = useState(createGaze)
  const joy = useIdleJoy(seat, success && !still && !working && aim === 'answer')
  const happy = joy !== null

  useLayoutEffect(() => {
    const body = seat.current!
    if (happy) {
      gaze.look(4, 6)
      return
    }
    const point = aim === 'input' ? input.current : target.current
    if (!point || still) return
    const update = () => {
      const here = body.getBoundingClientRect()
      const there = point.getBoundingClientRect()
      const x = there.left + Math.min(there.width / 2, aim === 'input' ? 65 : 106) - here.left - here.width / 2
      const y = here.top + here.height / 2 - (aim === 'input' ? there.top + there.height / 2 : there.bottom - 16)
      const length = Math.max(1, Math.hypot(x, y))
      const up = shape === 'triangle' ? 14 : 23
      gaze.look(24 * x / length, y > 0 ? up * (0.46 + 0.54 * y / length) : -22 * Math.abs(y) / length)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(point)
    observer.observe(body.parentElement!)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [aim, shape, gaze, happy, input, still, target, working])

  return (
    <div ref={seat} className="companion" data-aim={aim} data-working={working} data-joy={happy} aria-hidden="true">
      <div className="companion-body">
        <BloubBot
          size={62}
          shape={shape}
          color={color}
          expression={joy === 'excited' ? 'excited' : expression}
          state={joy === 'wink' ? 'wink' : 'idle'}
          paper="#191621"
          gaze={still ? staticGaze[aim] : gaze.sample}
          frozenAt={still ? 1 : undefined}
        />
      </div>
      {happy && (
        <>
          <i className="twinkle" />
          <i className="twinkle" />
        </>
      )}
      <svg className="reply-drops" width="48" height="30" viewBox="0 0 64 40">
        <g fill={color} filter="url(#meld)">
          <circle cx="32" cy="20" r="5.6" />
          <circle cx="32" cy="20" r="5.6" />
          <circle cx="32" cy="20" r="5.6" />
        </g>
      </svg>
    </div>
  )
})
