import { BloubBot, type GazeScript } from '@meowsora/bloub'
import { memo, useRef } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { useHover } from './Agents'
import { Drops } from './Drops'

type Props = { agent: AgentId; working: boolean }

// Patrzy na odpowiedź nad sobą. Kąt jest mały, żeby u trójkątnego Atlasa było widać oba oczy.
const gaze: GazeScript = () => ({ yaw: 16, pitch: 16, mix: 1, spin: 0, wander: 0.22 })

/** Jedna postać na wątek. Podczas pracy zastępują ją trzy krople. */
export const Companion = memo(function Companion({ agent, working }: Props) {
  const { shape, color, expression } = useAgent(agent)
  const seat = useRef<HTMLDivElement>(null)
  const { hovered, joy } = useHover(seat, !working)

  return (
    <div ref={seat} className="companion" data-working={working} data-joy={joy} aria-hidden="true">
      <div className="companion-body">
        <BloubBot
          size={62}
          shape={shape}
          color={color}
          expression={joy ? 'excited' : expression}
          paper="#191621"
          gaze={gaze}
          initialPhase={1}
          paused={!hovered}
        />
      </div>
      {joy && (
        <>
          <i className="twinkle" />
          <i className="twinkle" />
        </>
      )}
      <Drops color={color} />
    </div>
  )
})
