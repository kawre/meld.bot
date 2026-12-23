import { memo, useRef } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { useAttention } from '../lib/attention'
import { useFeeling } from '../lib/feelings'
import { skin } from '../skin'
import { useGlance } from './Agents'

type Props = { agent: AgentId; working: boolean }

/** One character per thread. While working, a work indicator replaces it. */
export const Companion = memo(function Companion({ agent, working }: Props) {
  const seat = useRef<HTMLDivElement>(null)
  const figure = useGlance(seat, useAgent(agent), working)
  const feeling = useFeeling(agent)
  const gaze = useAttention(seat, !working)

  return (
    <div ref={seat} className="companion" aria-hidden="true">
      <skin.Figure {...figure} feeling={feeling} gaze={gaze} size={40} variant="companion" />
    </div>
  )
})
