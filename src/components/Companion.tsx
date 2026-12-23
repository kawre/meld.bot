import { memo, useRef } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { skin } from '../skin'
import { useGlance } from './Agents'

type Props = { agent: AgentId; working: boolean }

/** Jedna postać na wątek. Podczas pracy zastępuje ją znak pracy. */
export const Companion = memo(function Companion({ agent, working }: Props) {
  const seat = useRef<HTMLDivElement>(null)
  const figure = useGlance(seat, useAgent(agent), working)

  return (
    <div ref={seat} className="companion" aria-hidden="true">
      <skin.Figure {...figure} size={40} variant="companion" />
    </div>
  )
})
