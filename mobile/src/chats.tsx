import { createContext, type ReactNode, use, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, AppState, Share } from 'react-native'
import { t } from '../../src/i18n'
import { type Agent, agentOf, LEAD, useAgents } from '../../src/lib/agents'
import type { Connection } from '../../src/lib/api'
import type { Mirror } from '../../src/lib/mirror'
import { useChats, useLayout } from '../../src/lib/useChats'
import type { Chat } from '../../src/types'
import { ask } from './ask'
import type { Command } from './ui/held-types'
import type { Server } from './servers'
import { useConsent } from './useConsent'

/** What the "Chats" tab shows. */
export type Filter = { /** Only with this agent. */ agent?: string; unread: boolean }

type Value = ReturnType<typeof useChats> & {
  mirror: Mirror
  setStatus: Mirror['setStatus']
  /** The open server. */
  server: Server
  /** Address and code of the open server, for requests outside the mirror. */
  connection: Connection
  /** The order of agents and the groups, the same as on the computer. */
  arranged: ReturnType<typeof useLayout>
  /** The agent a new chat will start with. */
  picked: string
  filter: Filter
  setFilter(filter: Filter): void
  /** Agents that are doing something right now. */
  working: string[]
  start(agent: string): void
  /** Asks for confirmation and deletes the chat. */
  askRemove(chat: Chat, onRemoved?: () => void): void
  /** Chat actions, the same in the agent sheet and on the list. */
  actionsOf(chat: Chat, onRemoved?: () => void): Command[]
}

/** The agent's chats, newest first; those of removed agents go to the lead, as on the computer. */
export const chatsOf = (chats: Chat[], agents: Record<string, Agent>, id: string) =>
  chats
    .filter(({ agent }) => (agent && agents[agent] ? agent : LEAD) === id)
    .sort((a, b) => b.updatedAt - a.updatedAt)

const Context = createContext<Value | null>(null)

const onProblem = (message: string) => Alert.alert(t('Something went wrong'), message)
const subscribe = (listener: () => void) => {
  const change = AppState.addEventListener('change', listener)
  return () => change.remove()
}
const isPresent = () => AppState.currentState === 'active'

/** Chats shared by the list, the chat screen and the agent picker. */
export function ChatsProvider({ server, mirror, connection, children }: { server: Server; mirror: Mirror; connection: Connection; children: ReactNode }) {
  // A missing account or a limit is described by the reply itself, so we do not interrupt the chat with another screen.
  const state = useChats(mirror, { present: useSyncExternalStore(subscribe, isPresent), onProblem })
  const { chats, inFlight, helping, asks, status, open, rename, remove, answer } = state
  const arranged = useLayout(mirror, onProblem)
  const reply = useRef(answer)
  useEffect(() => {
    reply.current = answer
  })
  useConsent(asks, status?.safe ?? false, useCallback((id, given) => reply.current(id, given), []), connection)
  const [choice, setPicked] = useState(LEAD)
  const [filter, setFilter] = useState<Filter>({ unread: false })
  const working = [...helping, ...chats.filter(({ id }) => inFlight.includes(id)).map((chat) => chat.agent ?? LEAD)]

  function start(agent: string) {
    setPicked(agent)
    open(null)
  }

  // Stable functions: list rows are not redrawn with every word of a reply.
  const agents = useAgents()
  // The agent may have been removed in the meantime.
  const picked = agents[choice] ? choice : LEAD
  const latest = useRef({ remove, rename, agents })
  useEffect(() => {
    latest.current = { remove, rename, agents }
  })
  const askRemove = useCallback((chat: Chat, onRemoved?: () => void) => {
    Alert.alert(t('Delete the chat?'), chat.title, [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Delete'),
        style: 'destructive',
        onPress: () => {
          latest.current.remove(chat)
          onRemoved?.()
        },
      },
    ])
  }, [])
  const actionsOf = useCallback((chat: Chat, onRemoved?: () => void): Command[] => [
    { title: t('Rename chat'), icon: 'rename', onPress: () => askName(chat, latest.current.rename) },
    { title: t('Share chat'), icon: 'share', onPress: () => share(chat, agentOf(latest.current.agents, chat.agent).name) },
    { title: t('Delete chat'), icon: 'remove', destructive: true, onPress: () => askRemove(chat, onRemoved) },
  ], [askRemove])

  return <Context value={{ ...state, mirror, server, connection, setStatus: mirror.setStatus, arranged, picked, filter, setFilter, working, start, askRemove, actionsOf }}>{children}</Context>
}

function askName({ id, title }: Chat, rename: (id: string, title: string) => void) {
  ask({
    title: t('Rename'),
    action: t('Save'),
    value: title,
    onAnswer: (text) => {
      const name = text.slice(0, 80)
      if (name !== title) rename(id, name)
    },
  })
}

/** The system share sheet for the whole chat as text, without progress notes. */
function share({ title, messages }: Chat, agent: string) {
  const message = messages
    .filter(({ text, step }) => text && !step)
    .map(({ role, text }) => `${role === 'user' ? t('You') : agent}: ${text}`)
    .join('\n\n')
  void Share.share({ title, message }).catch(() => {})
}

export function useConversations() {
  const value = use(Context)
  if (!value) throw new Error('ChatsProvider is missing')
  return value
}
