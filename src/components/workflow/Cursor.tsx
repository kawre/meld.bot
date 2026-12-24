import type { CSSProperties } from 'react'
import { EDITOR } from '../../../core/flow.js'
import { type AgentId, useAgent } from '../../lib/agents'
import type { Point } from '../../lib/flow/geometry'
import { Avatar } from '../Agents'

type Props = { agent: AgentId; at: Point; zoom: number; down: boolean; /** Its hand moves by itself; otherwise it rests and only drifts. */ busy: boolean; gone: boolean }

/** The agent's own cursor: an arrow in its color, with its face and name on a tag. Its size does not depend on the zoom. */
export function Cursor({ agent, at, zoom, down, busy, gone }: Props) {
  const { name, color } = useAgent(agent)
  return (
    <div
      className="flow-cursor"
      data-busy={busy || undefined}
      data-down={down || undefined}
      data-gone={gone || undefined}
      aria-hidden="true"
      style={{ '--agent': color, transform: `translate(${at.x}px, ${at.y}px) scale(${1 / zoom})` } as CSSProperties}
    >
      <svg width="24" height="26" viewBox="0 0 24 26">
        <path d="M3 2.6 20.4 11a1.6 1.6 0 0 1-.2 3l-6.7 1.9a2 2 0 0 0-1.2 1L9 23a1.6 1.6 0 0 1-3-.3L1 4.6A1.6 1.6 0 0 1 3 2.6Z" />
      </svg>
      <span className="flow-tag">{agent !== EDITOR && <Avatar agent={agent} size={20} glance="off" />}{name}</span>
    </div>
  )
}
