import { BloubBot } from '@meowsora/bloub'
import { PlushBot } from '@meowsora/bloub/plush'
import { ArrowUpLeft, Check, Plus, SlidersHorizontal } from 'lucide-react'
import { memo, useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { type Agent, type AgentId, agentOf, useAgent, useAgents } from '../lib/agents'
import type { Status } from '../types'
import { ModelIcon } from './ModelIcon'

const motion = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  motion.addEventListener('change', update)
  return () => motion.removeEventListener('change', update)
}
const reduced = () => motion.matches

export const useReducedMotion = () => useSyncExternalStore(subscribe, reduced)

type FaceProps = {
  look: Pick<Agent, 'shape' | 'color' | 'expression'>
  size: number
  busy?: boolean
  plush?: boolean
  wink?: boolean
}

export function Face({ look: { shape, color, expression }, size, busy, plush, wink }: FaceProps) {
  const still = useReducedMotion()
  const face = { shape, color, expression, size, fps: 30 }
  return (
    <span className="agent-face" aria-hidden="true" style={plush ? undefined : { width: size, height: size }}>
      {plush ? (
        <PlushBot {...face} follow={!still} frozenAt={still ? 1 : undefined}
          initialPhase={(shape.length * 1.7) % 9} eyeScale={1.2} state={wink && !still ? 'wink' : 'idle'} />
      ) : (
        <BloubBot {...face} paper="#191621" state={busy ? 'thinking' : 'idle'} frozenAt={still || !busy ? 1 : undefined} />
      )}
    </span>
  )
}

export const Avatar = memo(function Avatar({ agent, ...props }: Omit<FaceProps, 'look'> & { agent?: AgentId }) {
  return <Face look={useAgent(agent)} {...props} />
})

type PickerProps = {
  status: Status | null
  selected: AgentId
  choose(id: AgentId): void
  insert(text: string): void
  /** Bez agenta: nowy. */
  onEdit(id?: AgentId): void
}

export function Welcome({ status, selected, choose, insert, onEdit }: PickerProps) {
  const agents = useAgents()
  const { name, prompts } = agentOf(agents, selected)
  const editable = Boolean(status?.editable)
  const tiles = Object.keys(agents).length + Number(editable)
  const cols = tiles > 6 ? Math.min(6, Math.ceil(tiles / 2)) : tiles
  const [wink, setWink] = useState<AgentId | null>(null)
  useEffect(() => {
    if (!wink) return
    const timer = setTimeout(() => setWink(null), 650)
    return () => clearTimeout(timer)
  }, [wink])

  return (
    <div className="welcome">
      <section className="team" aria-labelledby="team-title">
        <h1 id="team-title">Z kim dziś pogadasz?</h1>
        <div className="agents" data-rows={tiles > 6 ? 2 : 1} role="group" aria-label="Wybierz agenta" style={{ '--cols': cols } as CSSProperties}>
          {Object.entries(agents).map(([id, { name, role, color }]) => {
            const job = editable && status?.agents[id]
            return (
              <button type="button" key={id} aria-pressed={selected === id} onClick={() => { choose(id); setWink(id) }}
                style={{ '--tint': color } as CSSProperties}>
                <Avatar agent={id} size={168} plush wink={wink === id} />
                <strong>{name}{selected === id && <Check size={13} strokeWidth={3} />}</strong>
                <small>{role}</small>
                {job && job.ready && (
                  <small className="via">
                    <ModelIcon provider={job.provider} model={job.model} size={13} />
                    {status.providers.find((provider) => provider.id === job.provider)?.label}
                  </small>
                )}
              </button>
            )
          })}
          {editable && (
            <button type="button" className="new-agent" onClick={() => onEdit()}>
              <span className="agent-face"><Plus /></span>
              <strong>Nowy agent</strong>
            </button>
          )}
        </div>
        <div className="starters" role="group" aria-label={`Podpowiedzi · ${name}`}>
          {prompts.map(([title, text]) => (
            <button type="button" key={title} onClick={() => insert(text)}>
              <ArrowUpLeft size={15} />{title}
            </button>
          ))}
          {editable && (
            <button type="button" onClick={() => onEdit(selected)}>
              <SlidersHorizontal size={14} />Edytuj agenta
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
