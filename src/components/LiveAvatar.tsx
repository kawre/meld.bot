import { BloubBot, type GazeScript } from '@meowsora/bloub'
import { memo, useEffect, useRef, useState } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { Avatar, useReducedMotion } from './Agents'
import { useIdleJoy } from './Companion'
import { Drops } from './Drops'

type Props = { agent?: AgentId; size: number; busy?: boolean }

// Spokojnie przed siebie, z lekkim ruchem oczu.
const ahead: GazeScript = () => ({ yaw: 0, pitch: 4, mix: 1, spin: 0, wander: 0.22 })

/** Awatar w panelu: mruga i cieszy się jak postać w rozmowie, a podczas pracy ma w rogu kropki. */
export const LiveAvatar = memo(function LiveAvatar({ agent, size, busy = false }: Props) {
  const { shape, color, expression } = useAgent(agent)
  const still = useReducedMotion()
  const seat = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  const lively = visible && !still
  const joy = useIdleJoy(seat, lively && !busy)

  // Przewinięte poza ekran awatary stoją, żeby długa historia nie zajmowała procesora.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(seat.current!)
    return () => observer.disconnect()
  }, [])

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
            gaze={ahead}
          />
        </span>
      ) : (
        <Avatar agent={agent} size={size} />
      )}
      {busy && (
        <span className="working-badge" data-working="true">
          <Drops color={color} />
        </span>
      )}
    </span>
  )
})
