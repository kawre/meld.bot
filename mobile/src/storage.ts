import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import type { Chat } from '../../src/types'

const PREFIX = 'chat.'

/** Każda rozmowa ma własny klucz, więc zapisujemy tylko te, które się zmieniły. */
export async function loadChats(): Promise<Chat[]> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX))
    return (await AsyncStorage.multiGet(keys)).flatMap(([, value]) => (value ? [JSON.parse(value) as Chat] : []))
  } catch {
    return []
  }
}

/** Zapisuje z małym opóźnieniem, a przy chowaniu aplikacji od razu. */
export function usePersisted(chats: Chat[]) {
  const latest = useRef(chats)
  const saved = useRef(chats)
  const flush = useRef(() => {
    const before = new Map(saved.current.map((chat) => [chat.id, chat]))
    const changed = latest.current.filter((chat) => before.get(chat.id) !== chat)
    for (const { id } of latest.current) before.delete(id)
    saved.current = latest.current
    if (changed.length > 0) void AsyncStorage.multiSet(changed.map((chat) => [PREFIX + chat.id, JSON.stringify(chat)])).catch(() => {})
    if (before.size > 0) void AsyncStorage.multiRemove([...before.keys()].map((id) => PREFIX + id)).catch(() => {})
  })

  useEffect(() => {
    latest.current = chats
    const timer = setTimeout(flush.current, 400)
    return () => clearTimeout(timer)
  }, [chats])
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => state !== 'active' && flush.current())
    return () => listener.remove()
  }, [])
}
