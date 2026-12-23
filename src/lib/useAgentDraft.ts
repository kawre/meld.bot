import { useState } from 'react'
import type { Assignment, Status } from '../types'
import { type AgentId, agentColors, LEAD, type Look, useAgents } from './agents'
import { type Connection, saveTeam } from './api'

type Options = {
  /** Brak oznacza nowego agenta. */
  agent?: AgentId
  status: Status
  /** Kształt nowego agenta. */
  shape: string
  /** Telefon podaje otwarty serwer. */
  to?: Connection
}

/** Edycja agenta, wspólna dla komputera i telefonu. Wbudowani mają stałą nazwę i wygląd. */
export function useAgentDraft({ agent, status, shape, to }: Options) {
  const agents = useAgents()
  // Stan z chwili otwarcia okna. Gdy ktoś zmieni agenta na innym urządzeniu, serwer odrzuci zapis, zamiast zgubić tamtą zmianę.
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
    /** Własny agent: można zmienić mu nazwę i wygląd. */
    own,
    note: status.providers.find(({ id }) => id === job.provider)?.note,
    async save({ think, notes }: { think: boolean; notes: string }) {
      // Telefon i przeglądarka bez HTTPS nie mają `crypto.randomUUID`.
      const id = agent ?? `agent-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
      const { name, role, shape, color } = look
      const custom = own ? { custom: { name, role, shape, color } } : {}
      return { id, status: await saveTeam({ [id]: { ...job, ...custom, think, notes, rev: saved?.rev ?? 0 } }, to) }
    },
    remove: (id: AgentId) => saveTeam({ [id]: null }, to),
  }
}
