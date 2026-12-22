import { PanelLeft, Plus, Search, Settings2, SquarePen, Star } from 'lucide-react'
import { useState, type PointerEvent } from 'react'
import { type AgentId, agentOf, LEAD, useAgents } from '../lib/agents'
import type { Chat } from '../types'
import { Avatar } from './Agents'
import { LiveAvatar } from './LiveAvatar'

type Props = {
  open: boolean
  narrow: boolean
  onSearch(): void
  chats: Chat[]
  /** Agent otwartej rozmowy. */
  agent: AgentId
  busy: string[]
  /** Agenci zajęci zadaniem od szefa. */
  helping: AgentId[]
  onToggle(open: boolean): void
  /** Ostatnia rozmowa agenta albo nowa, jeśli jeszcze żadnej nie było. */
  onAgent(id: AgentId): void
  /** Nowa rozmowa z bieżącym agentem. */
  onNew(): void
  /** Brak, gdy agentów nie można tu tworzyć. */
  onCreate?(): void
  onSettings(): void
}

/** Szef z gwiazdką, pod nim jego agenci. Rozmowy są w osobnym oknie wyszukiwania. */
export function Sidebar(props: Props) {
  const { open, narrow, chats, agent, busy, helping } = props
  const { onSearch, onToggle, onAgent, onNew, onCreate, onSettings } = props
  const agents = useAgents()
  const [tip, setTip] = useState<{ agent?: AgentId; title: string; text: string; top: number; left: number } | null>(null)
  const wide = open || narrow

  const hover = (content: { agent?: AgentId; title: string; text: string }) => ({
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse') return
      const box = event.currentTarget.getBoundingClientRect()
      setTip({ ...content, top: Math.min(box.top, innerHeight - 100), left: box.right + 8 })
    },
    onPointerLeave: () => setTip(null),
  })

  /** Awatar agenta zbiera stan wszystkich jego rozmów. */
  const member = (id: AgentId, size: number) => {
    const own = chats.filter((chat) => (agents[chat.agent ?? LEAD] ? (chat.agent ?? LEAD) : LEAD) === id)
    const unread = own.some((chat) => chat.unread)
    return {
      label: unread ? `${agents[id].name}, nowa odpowiedź` : agents[id].name,
      face: (
        <span className="member-face">
          <LiveAvatar size={size} agent={id} busy={helping.includes(id) || own.some((chat) => busy.includes(chat.id))} />
          {id === LEAD && <i className="star"><Star size={9} fill="currentColor" strokeWidth={0} /></i>}
          {unread && <i className="dot" />}
        </span>
      ),
    }
  }
  const team = Object.keys(agents).filter((id) => id !== LEAD)
  const choose = (id: AgentId) => {
    setTip(null)
    onAgent(id)
  }

  const toggle = (
    <button
      className="icon outlined"
      aria-label="Panel agentów"
      title="Panel agentów (Ctrl+B)"
      aria-expanded={open}
      onClick={() => onToggle(!open)}
    >
      <PanelLeft size={17} />
    </button>
  )
  const searchButton = (
    <button className="icon outlined" aria-label="Szukaj" title="Szukaj rozmów" onClick={onSearch}>
      <Search size={16} />
    </button>
  )
  const newButton = (
    <button className="icon outlined" aria-label="Nowa rozmowa" title={`Nowa rozmowa: ${agentOf(agents, agent).name}`} onClick={() => { setTip(null); onNew() }}>
      <SquarePen size={16} />
    </button>
  )

  return (
    <aside className="sidebar" id="history" aria-label="Agenci i rozmowy" inert={narrow && !open}>
      {wide ? (
        <>
          {narrow && (
            <div className="sidebar-head">
              {toggle}
              {searchButton}
            </div>
          )}
          <button className="home" aria-current={agent === LEAD ? 'true' : undefined} onClick={() => choose(LEAD)}>
            {member(LEAD, 56).face}
            {agents[LEAD].name}
          </button>
          <nav onScroll={() => setTip(null)}>
            <div className="section">
              <h2>Zespół</h2>
              {onCreate && (
                <button className="icon outlined" aria-label="Nowy agent" title="Nowy agent" onClick={onCreate}>
                  <Plus size={17} />
                </button>
              )}
            </div>
            <ul className="crew-list">
              {team.map((id) => (
                <li key={id}>
                  <button aria-label={member(id, 34).label} aria-current={agent === id ? 'true' : undefined} onClick={() => choose(id)}>
                    {member(id, 34).face}
                    <span>
                      <strong>{agents[id].name}</strong>
                      <small>{agents[id].role}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="sidebar-foot">
            <button className="account" onClick={onSettings}>
              <span className="icon outlined">
                <Settings2 size={16} />
              </span>
              Ustawienia
            </button>
            {newButton}
          </div>
        </>
      ) : (
        <>
          <nav className="tiles" aria-label="Agenci" onScroll={() => setTip(null)}>
            {[LEAD, ...team].map((id) => (
              <button
                key={id}
                className="tile"
                aria-label={member(id, 42).label}
                aria-current={agent === id ? 'true' : undefined}
                onClick={() => choose(id)}
                {...hover({ agent: id, title: agents[id].name, text: agents[id].role })}
              >
                {member(id, 42).face}
              </button>
            ))}
            {onCreate && (
              <button className="tile" aria-label="Nowy agent" title="Nowy agent" onClick={onCreate}>
                <span className="roster-new">
                  <Plus size={17} />
                </span>
              </button>
            )}
          </nav>
          {newButton}
          <button className="icon outlined" aria-label="Ustawienia" title="Ustawienia" onClick={onSettings}>
            <Settings2 size={16} />
          </button>
        </>
      )}

      {tip && (
        <div className="tip" style={{ top: tip.top, left: tip.left }} aria-hidden="true">
          <strong>
            <Avatar size={18} agent={tip.agent} />
            <span>{tip.title}</span>
          </strong>
          <p>{tip.text}</p>
        </div>
      )}
    </aside>
  )
}
