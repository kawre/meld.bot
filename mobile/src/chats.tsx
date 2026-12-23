import { createContext, type ReactNode, use, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, AppState, Share } from 'react-native'
import { type Agent, agentOf, LEAD, useAgents } from '../../src/lib/agents'
import type { Connection } from '../../src/lib/api'
import type { Mirror } from '../../src/lib/mirror'
import { useChats, useLayout } from '../../src/lib/useChats'
import type { Chat } from '../../src/types'
import { ask } from './ask'
import type { Command } from './ui/held-types'
import type { Server } from './servers'
import { useConsent } from './useConsent'

/** Co pokazuje zakładka „Rozmowy”. */
export type Filter = { /** Tylko z tym agentem. */ agent?: string; unread: boolean }

type Value = ReturnType<typeof useChats> & {
  setStatus: Mirror['setStatus']
  /** Otwarty serwer. */
  server: Server
  /** Adres i kod otwartego serwera, dla zapytań spoza lustra. */
  connection: Connection
  /** Kolejność agentów i grupy, te same co na komputerze. */
  arranged: ReturnType<typeof useLayout>
  /** Agent, z którym zacznie się nowa rozmowa. */
  picked: string
  filter: Filter
  setFilter(filter: Filter): void
  /** Agenci, którzy teraz coś robią. */
  working: string[]
  start(agent: string): void
  /** Pyta o zgodę i usuwa rozmowę. */
  askRemove(chat: Chat, onRemoved?: () => void): void
  /** Polecenia rozmowy, te same w oknie agenta i na liście. */
  actionsOf(chat: Chat, onRemoved?: () => void): Command[]
}

/** Rozmowy agenta od najnowszej; te po usuniętych agentach przejmuje szef, jak na komputerze. */
export const chatsOf = (chats: Chat[], agents: Record<string, Agent>, id: string) =>
  chats
    .filter(({ agent }) => (agent && agents[agent] ? agent : LEAD) === id)
    .sort((a, b) => b.updatedAt - a.updatedAt)

const Context = createContext<Value | null>(null)

const onProblem = (message: string) => Alert.alert('Nie udało się', message)
const subscribe = (listener: () => void) => {
  const change = AppState.addEventListener('change', listener)
  return () => change.remove()
}
const isPresent = () => AppState.currentState === 'active'

/** Rozmowy wspólne dla listy, czatu i wyboru agenta. */
export function ChatsProvider({ server, mirror, connection, children }: { server: Server; mirror: Mirror; connection: Connection; children: ReactNode }) {
  // Brak konta albo limit opisuje sama odpowiedź, więc nie przerywamy rozmowy innym ekranem.
  const state = useChats(mirror, { present: useSyncExternalStore(subscribe, isPresent), onProblem })
  const { chats, inFlight, helping, asks, status, open, rename, remove, answer } = state
  const arranged = useLayout(mirror, onProblem)
  const reply = useRef(answer)
  useEffect(() => {
    reply.current = answer
  })
  useConsent(asks, status?.safe ?? false, useCallback((id, given) => reply.current(id, given), []))
  const [choice, setPicked] = useState(LEAD)
  const [filter, setFilter] = useState<Filter>({ unread: false })
  const working = [...helping, ...chats.filter(({ id }) => inFlight.includes(id)).map((chat) => chat.agent ?? LEAD)]

  function start(agent: string) {
    setPicked(agent)
    open(null)
  }

  // Stałe funkcje: wiersze listy nie rysują się od nowa z każdym słowem odpowiedzi.
  const agents = useAgents()
  // Agenta można tymczasem usunąć.
  const picked = agents[choice] ? choice : LEAD
  const latest = useRef({ remove, rename, agents })
  useEffect(() => {
    latest.current = { remove, rename, agents }
  })
  const askRemove = useCallback((chat: Chat, onRemoved?: () => void) => {
    Alert.alert('Usunąć rozmowę?', chat.title, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          latest.current.remove(chat)
          onRemoved?.()
        },
      },
    ])
  }, [])
  const actionsOf = useCallback((chat: Chat, onRemoved?: () => void): Command[] => [
    { title: 'Zmień nazwę rozmowy', icon: 'rename', onPress: () => askName(chat, latest.current.rename) },
    { title: 'Udostępnij rozmowę', icon: 'share', onPress: () => share(chat, agentOf(latest.current.agents, chat.agent).name) },
    { title: 'Usuń rozmowę', icon: 'remove', destructive: true, onPress: () => askRemove(chat, onRemoved) },
  ], [askRemove])

  return <Context value={{ ...state, server, connection, setStatus: mirror.setStatus, arranged, picked, filter, setFilter, working, start, askRemove, actionsOf }}>{children}</Context>
}

function askName({ id, title }: Chat, rename: (id: string, title: string) => void) {
  ask({
    title: 'Zmień nazwę',
    action: 'Zapisz',
    value: title,
    onAnswer: (text) => {
      const name = text.slice(0, 80)
      if (name !== title) rename(id, name)
    },
  })
}

/** Systemowe udostępnianie całej rozmowy jako tekstu, bez komunikatów z pracy. */
function share({ title, messages }: Chat, agent: string) {
  const message = messages
    .filter(({ text, step }) => text && !step)
    .map(({ role, text }) => `${role === 'user' ? 'Ty' : agent}: ${text}`)
    .join('\n\n')
  void Share.share({ title, message }).catch(() => {})
}

export function useConversations() {
  const value = use(Context)
  if (!value) throw new Error('Brak ChatsProvider')
  return value
}
