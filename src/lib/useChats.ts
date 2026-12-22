import { useEffect, useRef, useState } from 'react'
import type { Attachment, Chat, Member, Message, Turn } from '../types'
import { ApiError, streamReply } from './api'
import { saveChats } from './db'

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** Po zakończeniu nikt już nie pracuje. */
const settled = (team: Member[]) =>
  team.map((member): Member => (member.state === 'working' ? { ...member, state: 'failed', text: 'Praca przerwana.' } : member))

/** `onRefused` uruchamia się, gdy brakuje klucza albo hasła. */
export function useChats(initial: Chat[], onRefused: () => void) {
  const [chats, setChats] = useState(initial)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [turns, setTurns] = useState<Record<string, Turn>>({})
  const replying = Object.keys(turns).filter((id) => turns[id].accepted)
  /** Agenci zajęci zadaniem od szefa. */
  const helping = Object.values(turns).flatMap(({ reply }) => (reply.team ?? []).filter(({ state }) => state === 'working').map(({ agent }) => agent))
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
    const prompt = history.at(-1)!
    const earlier = history.slice(0, -1)
    let accepted = false
    let text = ''
    let team: Member[] | undefined
    let lastPaint = -Infinity
    let timer: ReturnType<typeof setTimeout> | undefined

    function publish() {
      timer = undefined
      if (running.current.get(chatId) !== controller) return
      lastPaint = performance.now()
      const turn = { accepted, reply: { ...reply, text, ...(team && { team }) } }
      setTurns((all) => ({ ...all, [chatId]: turn }))
    }

    function complete(error?: string) {
      const sent: Message = { ...prompt, delivery: accepted ? 'received' : 'failed' }
      const message = { ...reply, text, ...(team && { team: settled(team) }), ...(error && { error }) }
      patch(chatId, (chat) => ({ ...chat, updatedAt: Date.now(), messages: [...earlier, sent, message] }))
    }

    running.current.set(chatId, controller)
    publish()
    try {
      const stream = streamReply(chatId, agent, history, think, controller.signal, () => {
        accepted = true
        publish()
      })
      for await (const chunk of stream) {
        if (controller.signal.aborted) return
        if (typeof chunk === 'string') text += chunk
        else team = chunk
        // Łącz drobne fragmenty przed kosztownym renderowaniem Markdowna.
        if (!timer) {
          const wait = lastPaint + 64 - performance.now()
          if (wait <= 0) publish()
          else timer = setTimeout(publish, wait)
        }
      }
      if (!controller.signal.aborted) complete(text ? undefined : 'Model nie zwrócił odpowiedzi. Ponów.')
    } catch (error) {
      if (controller.signal.aborted) return
      complete(error instanceof ApiError ? error.message : 'Coś poszło nie tak. Ponów odpowiedź.')
      if (error instanceof ApiError && ['setup', 'missing', 'password'].includes(error.code)) onRefused()
    } finally {
      clearTimeout(timer)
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
    setTurns(({ [chatId]: _, ...rest }) => rest)
  }

  function stop(chatId: string) {
    const turn = turns[chatId]
    if (!turn) return
    running.current.get(chatId)?.abort()
    patch(chatId, (chat) => {
      const messages = chat.messages.slice()
      const prompt = messages.at(-1)!
      messages[messages.length - 1] = { ...prompt, delivery: turn.accepted ? 'received' : 'cancelled' }
      const { text, team } = turn.reply
      if (text || team) messages.push({ ...turn.reply, ...(team && { team: settled(team) }), error: 'Odpowiedź zatrzymana.' })
      return { ...chat, messages }
    })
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
