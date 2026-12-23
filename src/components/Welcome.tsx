import type { CSSProperties } from 'react'
import { slugOf } from '../../core/skills.js'
import { t } from '../i18n'
import { type AgentId, useAgent } from '../lib/agents'
import { shortTime } from '../lib/time'
import type { Chat, Skill } from '../types'
import { Dot } from '../ui/Dot'
import { Row } from '../ui/Row'
import { Avatar } from './Agents'

type Props = {
  agent: AgentId
  /** The agent's own skills; the shared ones belong to nobody in particular. */
  skills?: Skill[]
  chats?: Chat[]
  insert(text: string): void
  onOpen?(chat: string): void
}

const ROWS = 4

/** An empty chat: the agent on its stage, what it can start with and where you left off. */
export function Welcome({ agent, skills = [], chats = [], insert, onOpen }: Props) {
  const { name, role, intro, color, prompts } = useAgent(agent)
  const starters = [
    ...prompts.map(([title, text]) => ({ title, note: text.trim().replace(/:$/, ''), text, icon: 'insert' as const })),
    ...skills.map(({ name: title, about }) => ({ title, note: about, text: `/${slugOf(title)} `, icon: 'skill' as const })),
  ].slice(0, ROWS)
  const recent = chats.filter((chat) => chat.agent === agent).toSorted((a, b) => b.updatedAt - a.updatedAt).slice(0, ROWS)
  return (
    <div className="welcome">
      <div className="welcome-page" style={{ '--tint': color } as CSSProperties}>
        <section className="stage" aria-labelledby="stage-title">
          <div>
            <h1 id="stage-title">{name}</h1>
            <p>{intro ?? role}</p>
          </div>
          <Avatar key={agent} agent={agent} size={380} plush />
        </section>
        <div className="welcome-lists">
          {starters.length > 0 && (
            <section aria-labelledby="starters-title">
              <h2 id="starters-title">{t('Start with')}</h2>
              {starters.map(({ title, note, text, icon }) => (
                <Row key={title} icon={icon} title={title} note={note} onPress={() => insert(text)} />
              ))}
            </section>
          )}
          {recent.length > 0 && onOpen && (
            <section aria-labelledby="recent-title">
              <h2 id="recent-title">{t('Recent chats')}</h2>
              {recent.map(({ id, title, updatedAt, unread }) => (
                <Row key={id} icon="chat" title={title} note={shortTime(updatedAt)} trail={unread && <Dot />} onPress={() => onOpen(id)} />
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
