import { useEffect, useRef, useState } from 'react'
import type { Attachment, Chat, Message, Turn } from '../types'
import { saveChats } from './db'
import { type Run, startRun } from './run'

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** `onRefused` uruchamia się, gdy brakuje klucza albo hasła. */
export function useChats(initial: Chat[], onRefused: () => void) {
  const [chats, setChats] = useState(initial)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [turns, setTurns] = useState<Record<string, Turn>>({})
  const replying = Object.keys(turns).filter((id) => turns[id].accepted)
  /** Agenci zajęci zadaniem od szefa. */
  const helping = Object.values(turns).flatMap(({ tail }) => tail.flatMap(({ team }) => team ?? []).filter(({ state }) => state === 'working').map(({ agent }) => agent))
  const running = useRef(new Map<string, Run>())
  const opened = useRef(activeId)
  usePersisted(chats)
  useEffect(() => {
    opened.current = activeId
  }, [activeId])

  const active = chats.find((chat) => chat.id === activeId) ?? null

  const patch = (id: string, change: (chat: Chat) => Chat) =>
    setChats((all) => all.map((chat) => (chat.id === id ? change(chat) : chat)))

  function answer(chatId: string, agent: Chat['agent'], history: Message[], think: boolean) {
    const run = startRun({
      chat: chatId, agent, history, think, newId,
      onChange: (turn) => setTurns((all) => ({ ...all, [chatId]: turn })),
    })
    running.current.set(chatId, run)
    void run.done.then((outcome) => {
      if (!outcome) return
      const { messages, again, refused } = outcome
      finish(chatId)
      patch(chatId, (chat) => ({ ...chat, updatedAt: Date.now(), messages }))
      if (again) return answer(chatId, agent, messages, think)
      if (opened.current !== chatId) patch(chatId, (chat) => ({ ...chat, unread: true }))
      if (refused) onRefused()
    })
  }

  function open(id: string | null) {
    setActiveId(id)
    if (chats.find((chat) => chat.id === id)?.unread) patch(id!, ({ unread: _, ...chat }) => chat)
  }

  function finish(chatId: string) {
    running.current.delete(chatId)
    setTurns(({ [chatId]: _, ...rest }) => rest)
  }

  function stop(chatId: string) {
    const run = running.current.get(chatId)
    if (!run) return
    const messages = run.stop()
    patch(chatId, (chat) => ({ ...chat, messages }))
    finish(chatId)
  }

  /** W trakcie odpowiedzi dopisuje do niej wiadomość, zamiast zaczynać nową. */
  function send(text: string, files: Attachment[], think: boolean, agent: Chat['agent']) {
    const message: Message = { id: newId(), role: 'user', text, at: Date.now(), ...(files.length && { files }) }
    const run = active && running.current.get(active.id)
    if (run) return run.steer(message)
    const id = active?.id ?? newId()
    const messages = [...(active?.messages ?? []), message]
    if (active) {
      patch(id, (chat) => ({ ...chat, messages, updatedAt: Date.now() }))
    } else {
      const title = (text || files[0].name).replace(/\s+/g, ' ').slice(0, 80)
      setChats((all) => [{ id, agent, title, updatedAt: Date.now(), messages }, ...all])
      setActiveId(id)
    }
    answer(id, agent, messages, think)
  }

  function retry(think: boolean) {
    if (!active) return
    const last = active.messages.findLastIndex((message) => message.role === 'user')
    const messages = active.messages.slice(0, last + 1)
    patch(active.id, (chat) => ({ ...chat, messages }))
    answer(active.id, active.agent, messages, think)
  }

  function remove(chat: Chat) {
    stop(chat.id)
    setChats((all) => all.filter(({ id }) => id !== chat.id))
    if (activeId === chat.id) setActiveId(null)
  }

  const restore = (chat: Chat) => setChats((all) => [...all, chat])

  return { chats, active, turn: active ? turns[active.id] : undefined, replying, helping, open, send, stop, retry, remove, restore }
}

/** Zapis z małym opóźnieniem, a przy zamykaniu lub chowaniu aplikacji od razu. */
function usePersisted(chats: Chat[]) {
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
