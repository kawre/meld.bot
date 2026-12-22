import { BloubBot } from '@meowsora/bloub'
import { Check } from 'lucide-react'
import { Mark } from './Mark'

export const agents = {
  meldbot: { name: 'Meldbot', role: 'Na co dzień', shape: 'ghost', color: '#A58BFF' },
  byte: { name: 'Byte', role: 'Programowanie', shape: 'squircle', color: '#56D6B0' },
  luna: { name: 'Luna', role: 'Pisanie i redakcja', shape: 'cloud', color: '#FF8EA8' },
  atlas: { name: 'Atlas', role: 'Analiza i planowanie', shape: 'triangle', color: '#FFB547' },
} as const

export type AgentId = keyof typeof agents

export function Avatar({ id, size, busy = false }: { id: AgentId; size: number; busy?: boolean }) {
  const { shape, color } = agents[id]
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <span aria-hidden="true" className="agent-face">
      <BloubBot shape={shape} color={color} size={size} state={busy ? 'thinking' : 'idle'}
        follow={!still} frozenAt={still ? 1 : undefined} />
    </span>
  )
}

export function AgentPicker({ selected, choose }: { selected: AgentId; choose(id: AgentId): void }) {
  return (
    <div className="welcome">
      <div className="agents" role="group" aria-label="Wybierz agenta">
        <h1><Mark size={32} /> Wybierz agenta</h1>
        {(Object.keys(agents) as AgentId[]).map((id) => (
          <button key={id} aria-pressed={selected === id} onClick={() => choose(id)}>
            {selected === id && <Check size={16} aria-hidden />}
            <Avatar id={id} size={76} />
            <strong>{agents[id].name}</strong>
            <small>{agents[id].role}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
