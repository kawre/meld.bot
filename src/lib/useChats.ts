import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Answer, Attachment, Chat } from '../types'
import type { ApiError } from './api'
import { LEAD, useAgents } from './agents'
import { arrange, type Layout } from './layout'
import type { Mirror } from './mirror'

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

type Options = {
  /** Użytkownik widzi teraz aplikację, więc otwarta rozmowa jest przeczytana. */
  present: boolean
  /** Polecenie się nie udało, np. nie ma połączenia. */
  onProblem(message: string): void
  /** Odpowiedź na pytanie zadane na tym urządzeniu nie ruszyła bez klucza albo logowania. */
  onRefused?(): void
}

/** Rozmowy ze wspólnego serwera i to, co można z nimi zrobić. */
export function useChats(mirror: Mirror, { present, onProblem, onRefused }: Options) {
  const { command } = mirror
  const { chats: all, turns, asks, status, online } = useSyncExternalStore(mirror.subscribe, mirror.read, mirror.read)
  const [activeId, setActiveId] = useState<string | null>(null)
  const chats = useMemo(() => all.map((chat) => (chat.id === activeId && chat.unread ? { ...chat, unread: undefined } : chat)), [all, activeId])
  const active = chats.find((chat) => chat.id === activeId) ?? null
  const inFlight = Object.keys(turns)
  const replying = inFlight.filter((id) => turns[id].accepted)
  /** Agenci zajęci zadaniem od szefa. */
  const helping = Object.values(turns).flatMap(({ tail }) => tail.flatMap(({ team }) => team ?? []).filter(({ state }) => state === 'working').map(({ agent }) => agent))

  const run = (work: Promise<unknown>) => void work.catch((error: Error) => onProblem(error.message))

  const unread = present && all.some((chat) => chat.id === activeId && chat.unread)
  useEffect(() => {
    if (unread) void command('read', { chat: activeId }).catch(() => {})
  }, [unread, activeId])

  const asked = useRef<string>(null)
  const ended = active && !turns[active.id] ? active.messages.at(-1) : undefined
  const settle = useEffectEvent((refused?: boolean) => {
    if (asked.current !== activeId) return
    asked.current = null
    if (refused) onRefused?.()
  })
  useEffect(() => {
    if (ended?.role === 'assistant') settle(ended.refused)
  }, [ended])

  /** W trakcie odpowiedzi serwer dopisze do niej wiadomość, zamiast zaczynać nową. */
  function send(text: string, files: Attachment[], think: boolean, agent: Chat['agent']) {
    const id = active?.id ?? newId()
    mirror.send({ chat: id, agent, think, message: { id: newId(), role: 'user', text, at: Date.now(), ...(files.length > 0 && { files }) } })
    setActiveId(id)
    asked.current = id
  }
  function retry(think: boolean) {
    if (!active) return
    asked.current = active.id
    if (mirror.resend(active.id)) return
    run(command('retry', { chat: active.id, after: active.messages.at(-1)?.id, think }))
  }
  function remove(chat: Chat) {
    run(mirror.remove(chat.id))
    if (activeId === chat.id) setActiveId(null)
  }

  return {
    chats, active, turn: active ? turns[active.id] : undefined, inFlight, replying, helping, asks, status, online,
    open: setActiveId, send, retry, remove,
    stop: (chat: string) => run(mirror.stop(chat)),
    rename: (chat: string, title: string) => run(mirror.rename(chat, title)),
    restore: (chat: Chat) => run(mirror.restore(chat)),
    // Ktoś mógł już odpowiedzieć na innym urządzeniu; wtedy prośba sama zniknie.
    answer: (id: string, answer: Answer) => void command('answer', { id, answer }).catch((error: ApiError) => error.code !== 'conflict' && onProblem(error.message)),
  }
}

/** Kolejność agentów i grupy, wspólne dla wszystkich urządzeń. */
export function useLayout(mirror: Mirror, onProblem: (message: string) => void) {
  const agents = useAgents()
  const { layout: saved } = useSyncExternalStore(mirror.subscribe, mirror.read, mirror.read)
  const team = useMemo(() => Object.keys(agents).filter((id) => id !== LEAD), [agents])
  const layout = useMemo(() => arrange(saved, team), [saved, team])
  const change = useCallback((edit: (layout: Layout) => Layout) => {
    mirror.arrange((now) => edit(arrange(now, team))).catch((error: Error) => onProblem(error.message))
  }, [mirror, team, onProblem])
  return [layout, change] as const
}
