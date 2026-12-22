import { memo, useRef } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { skin } from '../skin'
import { useGlance } from './Agents'

type Props = { agent: AgentId; working: boolean }

/** Jedna postać na wątek. Podczas pracy zastępuje ją znak pracy. */
export const Companion = memo(function Companion({ agent, working }: Props) {
  const look = useAgent(agent)
  const seat = useRef<HTMLDivElement>(null)
  const glad = useGlance(seat, !working)

  return (
    <div ref={seat} className="companion" aria-hidden="true">
      <skin.Figure look={look} size={62} variant="companion" activity={working ? 'working' : glad ? 'glance' : 'idle'} />
    </div>
  )
})
