import { useState } from 'react'
import type { Assignment, Skill, Status } from '../types'
import { type AgentId, agentColors, LEAD, type Look, useAgents } from './agents'
import { type Connection, saveTeam } from './api'

type Options = {
  /** Missing means a new agent. */
  agent?: AgentId
  status: Status
  /** Shape of a new agent. */
  shape: string
  /** The phone passes the open server. */
  to?: Connection
}

/** Agent editing, shared by the computer and the phone. Built-in ones have a fixed name and look. */
export function useAgentDraft({ agent, status, shape, to }: Options) {
  const agents = useAgents()
  // The state from when the window was opened. If someone changes the agent on another device, the server rejects the save instead of losing that change.
  const [saved] = useState(() => (agent ? status.agents[agent] : undefined))
  const [job, setJob] = useState<Assignment>(() => {
    const { provider, model } = saved ?? status.agents[LEAD]
    return { provider, model }
  })
  const [look, setLook] = useState<Look>(() => (agent && agents[agent]) || { name: '', role: '', shape, color: agentColors[1] })
  const own = !agent || Boolean(agents[agent]?.custom)

  return {
    saved,
    job,
    setJob,
    look,
    change: (part: Partial<Look>) => setLook((now) => ({ ...now, ...part })),
    /** A custom agent: its name and look can be changed. */
    own,
    note: status.providers.find(({ id }) => id === job.provider)?.note,
    async save({ think, notes, skills }: { think: boolean; notes: string; /** Without them, the saved ones stay. */ skills?: Skill[] }) {
      // The phone and a browser without HTTPS have no `crypto.randomUUID`.
      const id = agent ?? `agent-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
      const { name, role, shape, color } = look
      const custom = own ? { custom: { name, role, shape, color } } : {}
      return { id, status: await saveTeam({ [id]: { ...job, ...custom, think, notes, skills, rev: saved?.rev ?? 0 } }, to) }
    },
    remove: (id: AgentId) => saveTeam({ [id]: null }, to),
  }
}
