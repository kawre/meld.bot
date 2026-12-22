import { memo } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { skin } from '../skin'
import { Avatar } from './Agents'

type Props = { agent?: AgentId; size: number; busy?: boolean }

/** Awatar w panelu; podczas pracy agent ma w rogu znak pracy. */
export const LiveAvatar = memo(function LiveAvatar({ agent, size, busy = false }: Props) {
  const { color } = useAgent(agent)
  return (
    <span className="live-avatar" aria-hidden="true">
      <Avatar agent={agent} size={size} />
      {busy && (
        <span className="working-badge">
          <skin.Working color={color} />
        </span>
      )}
    </span>
  )
})
