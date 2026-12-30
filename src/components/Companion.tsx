import { memo, useRef } from 'react'
import { type AgentId, LEAD, useAgent } from '../lib/agents'
import { useAttention } from '../lib/attention'
import { useFeeling } from '../lib/feelings'
import { skin } from '../skin'
import { useGlance, useReducedMotion } from './Agents'

type Props = { agent: AgentId; working: boolean; failed?: boolean; size?: number }

/** One character per thread. While working, a work indicator replaces it. */
export const Companion = memo(function Companion({ agent, working, failed, size = 40 }: Props) {
  const seat = useRef<HTMLDivElement>(null)
  const figure = useGlance(seat, useAgent(agent), working)
  const reducedMotion = useReducedMotion()
  const feeling = useFeeling(agent)
  const gaze = useAttention(seat, !working)

  return (
    <div ref={seat} className="companion" aria-hidden="true">
      <skin.Figure
        {...figure}
        lead={agent === LEAD}
        failed={failed}
        reducedMotion={reducedMotion}
        feeling={feeling}
        gaze={gaze}
        size={size}
        variant="companion"
      />
    </div>
  )
})
