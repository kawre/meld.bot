import { useRef, useState, type CSSProperties, type Ref } from 'react'
import { t } from '../../i18n'
import { type AgentId, useAgent, useAgents } from '../../lib/agents'
import { useDismiss } from '../../lib/useDismiss'
import type { Account } from '../../lib/useAccounts'
import type { useChats } from '../../lib/useChats'
import { Icon } from '../../ui/Icon'
import { Press } from '../../ui/Press'
import { Row } from '../../ui/Row'
import { Spinner } from '../../ui/Spinner'
import { Activity } from '../Activity'
import { Avatar } from '../Agents'
import { Composer } from '../Composer'
import { ModelInfo } from '../ModelInfo'
import { Thread } from '../Thread'

type Props = {
  chat: ReturnType<typeof useChats>
  agent: AgentId
  onAgent(id: AgentId): void
  accounts: Account[]
  open: boolean
  insertRef: Ref<(text: string) => void>
  onNotice(text: string): void
  /** Opens the accounts, when the agent has none. */
  onAccounts(): void
}

/** The chat beside the board, where the user says what to build. */
export function FlowChat({ chat, agent, onAgent, accounts, open, insertRef, onNotice, onAccounts }: Props) {
  const { active, turn, status, loaded, online } = chat
  const [think, setThink] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const { color } = useAgent(agent)
  return (
    <aside className="aside flow-chat" id="aside" aria-label={t('Chat beside the board')} inert={!open}>
      <div className="flow-talk" style={{ '--agent': color } as CSSProperties}>
        <header className="topbar"><Who agent={agent} onAgent={onAgent} /></header>
        {loaded || online === false ? (
          <Thread
            key={active?.id ?? 'new'}
            chat={{ ...(active ?? { id: '', title: '', updatedAt: 0, messages: [] }), agent }}
            turn={turn}
            onRetry={() => chat.retry(think)}
            onPicture={chat.loadPicture}
            react={chat.canReact ? chat.react : undefined}
          />
        ) : <div className="loading"><Spinner size="large" label={t('Loading chats…')} /></div>}
        <div className="column dock">
          {turn && <Activity turn={turn} agent={agent} />}
          <Composer
            busy={Boolean(turn)}
            input={input}
            insertRef={insertRef}
            agent={agent}
            suggestion={active?.next}
            skills={[...(status?.agents[agent]?.skills ?? []), ...(status?.shared?.skills ?? [])]}
            think={think}
            onThink={setThink}
            onNotice={onNotice}
            onSend={(text, files) => {
              if (status && !(status.agents[agent] ?? status).ready) {
                onAccounts()
                return false
              }
              chat.send(text, files, think, agent)
              return true
            }}
            onStop={() => active && chat.stop(active.id)}
          />
          <ModelInfo job={status?.agents[agent]} accounts={accounts} messages={active?.messages} />
        </div>
      </div>
    </aside>
  )
}

/** Who builds the workflow. Another agent can take over at any moment. */
function Who({ agent, onAgent }: { agent: AgentId; onAgent(id: AgentId): void }) {
  const agents = useAgents()
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  useDismiss(open, area, () => setOpen(false))
  const { name } = useAgent(agent)
  return (
    <div className="menu-area" ref={area}>
      <Press className="flow-who" label={t('{name} builds the workflow. Choose another agent.', { name })} aria-expanded={open} onPress={() => setOpen(!open)}>
        <Avatar agent={agent} size={24} />
        <span>{name}</span>
        <Icon name="chevronDown" size={14} />
      </Press>
      {open && (
        <div className="ui-menu">
          {Object.entries(agents).map(([id, { name }]) => (
            <Row key={id} size="small" lead={<Avatar agent={id} size={22} />} title={name} selected={id === agent} onPress={() => {
              setOpen(false)
              onAgent(id)
            }} />
          ))}
        </div>
      )}
    </div>
  )
}
