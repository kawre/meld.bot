import { memo } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { Avatar } from './Agents'
import { Drops } from './Drops'

type Props = { agent?: AgentId; size: number; busy?: boolean }

/** Awatar w panelu; podczas pracy agent ma w rogu kropki. */
export const LiveAvatar = memo(function LiveAvatar({ agent, size, busy = false }: Props) {
  const { color } = useAgent(agent)
  return (
    <span className="live-avatar" aria-hidden="true">
      <Avatar agent={agent} size={size} />
      {busy && (
        <span className="working-badge" data-working="true">
          <Drops color={color} />
        </span>
      )}
    </span>
  )
})
