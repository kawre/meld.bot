import { useEffect, useRef, useState } from 'react'
import type { Attachment, Chat, Message } from '../types'
import { ApiError, streamReply } from './api'
import { saveChats } from './db'

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** `onRefused` uruchamia się, gdy brakuje klucza albo hasła. */
export function useChats(initial: Chat[], onRefused: () => void) {
  const [chats, setChats] = useState(initial)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string[]>([])
  const running = useRef(new Map<string, AbortController>())
  const opened = useRef(activeId)
  usePersisted(chats)
  useEffect(() => {
    opened.current = activeId
  }, [activeId])

  const active = chats.find((chat) => chat.id === activeId) ?? null

  const patch = (id: string, change: (chat: Chat) => Chat) =>
    setChats((all) => all.map((chat) => (chat.id === id ? change(chat) : chat)))

  async function answer(chatId: string, agent: Chat['agent'], history: Message[], think: boolean) {
    const controller = new AbortController()
    const reply: Message = { id: newId(), role: 'assistant', text: '', at: Date.now() }
    running.current.set(chatId, controller)
    setBusy((ids) => [...ids, chatId])

    let text = ''
    let shownAt = 0
    const show = (error?: string) => {
      shownAt = performance.now()
      const message = { ...reply, text, ...(error && { error }) }
      patch(chatId, (chat) => ({ ...chat, updatedAt: Date.now(), messages: [...history, message] }))
    }
    try {
      for await (const chunk of streamReply(chatId, agent, history, think, controller.signal)) {
        if (controller.signal.aborted) return
        text += chunk
        // Model bywa szybszy niż ekran, a każda zmiana przelicza cały Markdown.
        if (performance.now() - shownAt > 40) show()
      }
      if (!controller.signal.aborted) show(text ? undefined : 'Model nie zwrócił odpowiedzi. Ponów.')
    } catch (error) {
      if (controller.signal.aborted) return
      show(error instanceof ApiError ? error.message : 'Coś poszło nie tak. Ponów odpowiedź.')
      if (error instanceof ApiError && (error.code === 'setup' || error.code === 'password')) onRefused()
    } finally {
      // Po zatrzymaniu mogła już ruszyć nowa odpowiedź, jej stanu nie ruszamy.
      if (running.current.get(chatId) === controller) {
        finish(chatId)
        if (opened.current !== chatId) patch(chatId, (chat) => ({ ...chat, unread: true }))
      }
    }
  }

  function open(id: string | null) {
    setActiveId(id)
    if (chats.find((chat) => chat.id === id)?.unread) patch(id!, ({ unread: _, ...chat }) => chat)
  }

  function finish(chatId: string) {
    running.current.delete(chatId)
    setBusy((ids) => ids.filter((id) => id !== chatId))
  }

  function stop(chatId: string) {
    running.current.get(chatId)?.abort()
    finish(chatId)
  }

  function send(text: string, files: Attachment[], think: boolean, agent: Chat['agent']) {
    const message: Message = { id: newId(), role: 'user', text, at: Date.now(), ...(files.length && { files }) }
    const id = active?.id ?? newId()
    const messages = [...(active?.messages ?? []), message]
    if (active) {
      patch(id, (chat) => ({ ...chat, messages, updatedAt: Date.now() }))
    } else {
      const title = (text || files[0].name).replace(/\s+/g, ' ').slice(0, 80)
      setChats((all) => [{ id, agent, title, updatedAt: Date.now(), messages }, ...all])
      setActiveId(id)
    }
    void answer(id, agent, messages, think)
  }

  function retry(think: boolean) {
    if (!active) return
    const last = active.messages.findLastIndex((message) => message.role === 'user')
    const messages = active.messages.slice(0, last + 1)
    patch(active.id, (chat) => ({ ...chat, messages }))
    void answer(active.id, active.agent, messages, think)
  }

  function remove(chat: Chat) {
    stop(chat.id)
    setChats((all) => all.filter(({ id }) => id !== chat.id))
    if (activeId === chat.id) setActiveId(null)
  }

  const restore = (chat: Chat) => setChats((all) => [...all, chat])

  return { chats, active, busy, open, send, stop, retry, remove, restore }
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
