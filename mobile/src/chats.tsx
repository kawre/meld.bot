import { createContext, type ReactNode, use, useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from 'react-native'
import { LEAD } from '../../src/lib/agents'
import { useChats } from '../../src/lib/useChats'
import type { Chat } from '../../src/types'
import { usePersisted } from './storage'

type Value = ReturnType<typeof useChats> & {
  /** Agent, z którym zacznie się nowa rozmowa. */
  picked: string
  /** Agenci, którzy teraz coś robią. */
  working: string[]
  start(agent: string): void
  /** Pyta o zgodę i usuwa rozmowę. */
  askRemove(chat: Chat): void
}

const Context = createContext<Value | null>(null)

/** Rozmowy wspólne dla listy, czatu i wyboru agenta. */
export function ChatsProvider({ initial, children }: { initial: Chat[]; children: ReactNode }) {
  // Brak konta albo limit opisuje sama odpowiedź, więc nie przerywamy rozmowy innym ekranem.
  const state = useChats(initial, () => {})
  const { chats, replying, helping, open, remove } = state
  usePersisted(chats)
  const [picked, setPicked] = useState(LEAD)
  const working = [...helping, ...chats.filter(({ id }) => replying.includes(id)).map((chat) => chat.agent ?? LEAD)]

  function start(agent: string) {
    setPicked(agent)
    open(null)
  }

  // Stała funkcja: wiersze listy nie rysują się od nowa z każdym słowem odpowiedzi.
  const latest = useRef(remove)
  useEffect(() => {
    latest.current = remove
  })
  const askRemove = useCallback((chat: Chat) => {
    Alert.alert('Usunąć rozmowę?', chat.title, [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: () => latest.current(chat) },
    ])
  }, [])

  return <Context value={{ ...state, picked, working, start, askRemove }}>{children}</Context>
}

export function useConversations() {
  const value = use(Context)
  if (!value) throw new Error('Brak ChatsProvider')
  return value
}
