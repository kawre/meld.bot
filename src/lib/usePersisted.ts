import { useEffect, useRef } from 'react'
import type { Chat } from '../types'
import { saveChats } from './db'

/** Zapis z małym opóźnieniem, a przy zamykaniu lub chowaniu aplikacji od razu. */
export function usePersisted(chats: Chat[]) {
  const latest = useRef(chats)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    latest.current = chats
    timer.current ??= setTimeout(() => {
      timer.current = undefined
      saveChats(latest.current)
    }, 400)
  }, [chats])
  useEffect(() => {
    const flush = () => saveChats(latest.current)
    document.addEventListener('visibilitychange', flush)
    addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      removeEventListener('pagehide', flush)
    }
  }, [])
}
