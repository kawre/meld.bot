import { createContext, type ReactNode, use, useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Share } from 'react-native'
import { type Agent, agentOf, LEAD, useAgents } from '../../src/lib/agents'
import { useChats } from '../../src/lib/useChats'
import type { Chat } from '../../src/types'
import type { HeldAction } from './held-types'
import { usePersisted } from './storage'
import { isIOS } from './theme'

type Value = ReturnType<typeof useChats> & {
  /** Agent, z którym zacznie się nowa rozmowa. */
  picked: string
  /** Agenci, którzy teraz coś robią. */
  working: string[]
  start(agent: string): void
  /** Pyta o zgodę i usuwa rozmowę. */
  askRemove(chat: Chat, onRemoved?: () => void): void
  /** Polecenia rozmowy, te same w menu czatu i na liście. */
  actionsOf(chat: Chat, onRemoved?: () => void): HeldAction[]
}

/** Rozmowy agenta od najnowszej; te po usuniętych agentach przejmuje szef, jak na komputerze. */
export const chatsOf = (chats: Chat[], agents: Record<string, Agent>, id: string) =>
  chats
    .filter(({ agent }) => (agent && agents[agent] ? agent : LEAD) === id)
    .sort((a, b) => b.updatedAt - a.updatedAt)

const Context = createContext<Value | null>(null)

/** Rozmowy wspólne dla listy, czatu i wyboru agenta. */
export function ChatsProvider({ initial, children }: { initial: Chat[]; children: ReactNode }) {
  // Brak konta albo limit opisuje sama odpowiedź, więc nie przerywamy rozmowy innym ekranem.
  const state = useChats(initial, () => {})
  const { chats, replying, helping, open, rename, remove } = state
  usePersisted(chats)
  const [picked, setPicked] = useState(LEAD)
  const working = [...helping, ...chats.filter(({ id }) => replying.includes(id)).map((chat) => chat.agent ?? LEAD)]

  function start(agent: string) {
    setPicked(agent)
    open(null)
  }

  // Stałe funkcje: wiersze listy nie rysują się od nowa z każdym słowem odpowiedzi.
  const agents = useAgents()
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
  const actionsOf = useCallback((chat: Chat, onRemoved?: () => void): HeldAction[] => [
    // Okienko z polem tekstowym ma tylko iPhone.
    ...(isIOS ? [{ title: 'Zmień nazwę', symbol: 'pencil', onPress: () => askName(chat, latest.current.rename) } as const] : []),
    { title: 'Udostępnij', symbol: 'square.and.arrow.up', onPress: () => share(chat, agentOf(latest.current.agents, chat.agent).name) },
    { title: 'Usuń', symbol: 'trash', destructive: true, onPress: () => askRemove(chat, onRemoved) },
  ], [askRemove])

  return <Context value={{ ...state, picked, working, start, askRemove, actionsOf }}>{children}</Context>
}

function askName({ id, title }: Chat, rename: (id: string, title: string) => void) {
  Alert.prompt('Zmień nazwę', undefined, [
    { text: 'Anuluj', style: 'cancel' },
    {
      text: 'Zapisz',
      onPress: (value?: string) => {
        const name = value?.trim().slice(0, 80)
        if (name && name !== title) rename(id, name)
      },
    },
  ], 'plain-text', title)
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
