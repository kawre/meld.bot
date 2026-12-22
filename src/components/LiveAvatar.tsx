import { BloubBot } from '@meowsora/bloub'
import { memo, useEffect, useRef, useState } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { Avatar, useReducedMotion } from './Agents'
import { createGaze, useIdleJoy } from './Companion'

type Props = { agent?: AgentId; size: number; busy?: boolean }

/** Awatar w panelu: żyje jak postać w rozmowie, tylko patrzy za kursorem. */
export const LiveAvatar = memo(function LiveAvatar({ agent, size, busy = false }: Props) {
  const { shape, color, expression } = useAgent(agent)
  const still = useReducedMotion()
  const seat = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  const [gaze] = useState(createGaze)
  const lively = visible && !still && !busy
  const joy = useIdleJoy(seat, lively)

  // Przewinięte poza ekran awatary stoją, żeby długa historia nie zajmowała procesora.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(seat.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!lively) return
    const follow = ({ clientX, clientY }: PointerEvent) => {
      const box = seat.current!.getBoundingClientRect()
      const x = clientX - box.left - box.width / 2
      const y = box.top + box.height / 2 - clientY
      // Blisko kursora wzrok się uspokaja, zamiast skakać na boki.
      const length = Math.max(60, Math.hypot(x, y))
      const up = shape === 'triangle' ? 14 : 22
      gaze.look((24 * x) / length, ((y > 0 ? up : 22) * y) / length)
    }
    const rest = () => gaze.look(14, 12)
    addEventListener('pointermove', follow, { passive: true })
    document.documentElement.addEventListener('pointerleave', rest)
    return () => {
      removeEventListener('pointermove', follow)
      document.documentElement.removeEventListener('pointerleave', rest)
    }
  }, [lively, gaze, shape])

  return (
    <span className="live-avatar" ref={seat} data-joy={joy !== null} aria-hidden="true">
      {lively ? (
        <span className="agent-face" style={{ width: size, height: size }}>
          <BloubBot
            size={size}
            shape={shape}
            color={color}
            paper="#191621"
            fps={30}
            expression={joy === 'excited' ? 'excited' : expression}
            state={joy === 'wink' ? 'wink' : 'idle'}
            gaze={gaze.sample}
          />
        </span>
      ) : (
        <Avatar agent={agent} size={size} busy={busy} />
      )}
    </span>
  )
})
