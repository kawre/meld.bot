import { looksLikeEmoji, USER } from '../../core/reactions.js'
import { t } from '../i18n'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Access, Answer, Attachment, Chat, ChatJob, ChoiceAnswer, Message, ThreadLook } from '../types'
import type { ApiError } from './api'
import { asksOf } from './asks'
import type { Mirror } from './mirror'
import { follow, lineOf, unopened } from './reading'
import { mainOf } from './threads'

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** Only what was really filled in; the rest is up to the server. */
const chosen = ({ title, icon, color, goal }: ThreadLook): ThreadLook =>
  ({ ...(title?.trim() && { title: title.trim() }), ...(icon && { icon }), ...(color && { color }), ...(goal?.trim() && { goal: goal.trim() }) })

type Options = {
  /** The user is looking at the app now, so the open chat counts as read. */
  present: boolean
  /** The command failed, e.g. there is no connection. */
  onProblem(message: string): void
  /** The reply to a question asked on this device did not start for lack of a key or sign-in. */
  onRefused?(): void
  /** The chat to stay in, also before it arrives: the one beside a board. */
  own?: string
}

/** Chats from the shared server and what can be done with them. */
export function useChats(mirror: Mirror, { present, onProblem, onRefused, own }: Options) {
  const { command } = mirror
  const { chats: all, turns, unsent, asks: everyAsk, jobs, files, status, online, loaded } = useSyncExternalStore(mirror.subscribe, mirror.read, mirror.read)
  const [activeId, setActiveId] = useState<string | null>(own ?? null)
  // The chat beside a board can be open, but it is not on the list.
  const chats = useMemo(() => all.filter(({ workflow }) => !workflow).map((chat) => (chat.id === activeId && chat.unread ? { ...chat, unread: undefined } : chat)), [all, activeId])
  const main = mainOf(chats)
  const active = chats.find((chat) => chat.id === activeId) ?? all.find((chat) => chat.id === activeId) ?? null
  const failed = unsent.find((item) => item.chat === activeId && item.error)
  const blocked = failed && {
    id: failed.message.id,
    waiting: new Set(unsent.filter((item) => item.chat === failed.chat).map((item) => item.message.id)),
    retry: () => {
      asked.current = failed.chat
      mirror.resend(failed.chat, failed.message.id)
    },
    discard: () => mirror.discard(failed.chat, failed.message.id),
  }
  const [before, setReading] = useState(unopened)
  const reading = follow(before, { chat: activeId, present, online: online === true, chats: all, turns })
  if (reading !== before) setReading(reading)
  const line = useMemo(() => lineOf(reading, all.find(({ id }) => id === activeId), activeId ? turns[activeId] : undefined), [reading, all, turns, activeId])
  const [fresh, setFresh] = useState<Access>('normal')
  const access = active ? active.access ?? 'normal' : fresh
  const [freshJob, setFreshJob] = useState<ChatJob>()
  const job = active ? active.job : freshJob
  /** What the thread being started takes along. */
  const [origin, setOrigin] = useState<Chat['origin']>()
  /** Its name, icon, colour and purpose, as far as the user has chosen them. */
  const [look, setLook] = useState<ThreadLook>({})
  /** Without a chat it is a new side thread, which begins with the first message. */
  const open = useCallback((id: string | null, from?: Chat['origin']) => {
    setFresh('normal')
    setFreshJob(undefined)
    setOrigin(id ? undefined : from)
    setLook({})
    setActiveId(id)
  }, [])
  const asks = useMemo(() => asksOf(everyAsk, jobs, activeId), [everyAsk, jobs, activeId])
  const inFlightKey = Object.keys(turns).join('\0')
  const inFlight = useMemo(() => (inFlightKey ? inFlightKey.split('\0') : []), [inFlightKey])
  const replyingKey = inFlight.filter((id) => turns[id]?.accepted).join('\0')
  const replying = useMemo(() => (replyingKey ? replyingKey.split('\0') : []), [replyingKey])

  const run = (work: Promise<unknown>) => void work.catch((error: Error) => onProblem(error.message))

  const unread = present && all.some((chat) => chat.id === activeId && chat.unread)
  useEffect(() => {
    if (unread) void command('read', { chat: activeId }).catch(() => {})
  }, [unread, activeId])

  const watched = present && status?.push ? asks.map(({ id }) => id).join(' ') : ''
  useEffect(() => {
    if (watched) void command('seen', { asks: watched.split(' ') }).catch(() => {})
  }, [watched, command])

  /** A chat just asked for, e.g. a copy; it opens as soon as it arrives. */
  const [awaited, setAwaited] = useState<string | null>(null)
  if (awaited && all.some(({ id }) => id === awaited)) {
    setAwaited(null)
    setActiveId(awaited)
  }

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

  /** During a reply the server adds the message to it instead of starting a new one. */
  function send(text: string, files: Attachment[], think: boolean, agent: Chat['agent']) {
    const id = active?.id ?? own ?? newId()
    mirror.send({ chat: id, agent, think, ...(!active && fresh !== 'normal' && { access: fresh }), ...(!active && origin && { origin }), ...(!active && freshJob && { job: freshJob }), ...(!active && !own && Object.keys(chosen(look)).length > 0 && { thread: chosen(look) }), message: { id: newId(), role: 'user', text, at: Date.now(), ...(files.length > 0 && { files }) } })
    setActiveId(id)
    setFresh('normal')
    setFreshJob(undefined)
    setOrigin(undefined)
    setLook({})
    asked.current = id
  }
  /** Makes the thread right away, so that it waits on the list for its first message. */
  async function create() {
    const id = newId()
    try {
      await mirror.createThread(id, chosen(look), origin, freshJob)
      setAwaited(id)
    } catch (error) {
      onProblem((error as Error).message)
    }
  }
  function retry(think: boolean) {
    if (!active) return
    asked.current = active.id
    if (mirror.resend(active.id)) return
    run(command('retry', { chat: active.id, after: active.messages.at(-1)?.id, think }))
  }
  /** Whether changing this question goes on in a copy of the chat, because something follows its reply. */
  const continuesInCopy = (message: Message) =>
    Boolean(active && (turns[active.id] || active.messages.findLast(({ role }) => role === 'user')?.id !== message.id))
  function edit(message: Message, text: string, think: boolean) {
    if (!active) return
    const copy = continuesInCopy(message) ? newId() : undefined
    run(command('edit', { chat: active.id, message: message.id, next: { id: newId(), text }, copy, think }))
    if (copy) setAwaited(copy)
    asked.current = copy ?? active.id
  }
  function branch(message: Message) {
    if (!active) return
    const copy = newId()
    run(command('branch', { chat: active.id, after: message.id, copy }))
    setAwaited(copy)
  }
  /** Loads a picture from an agent. The server fetches it and sends it to all devices with the chat. */
  const loadPicture = useCallback((message: Message, index: number) => command('picture', { chat: activeId, message: message.id, index }), [command, activeId])
  const answerChoice = useCallback((message: Message, answer: ChoiceAnswer, reply: string, think = false) => {
    asked.current = activeId
    return command('choose', { chat: activeId, message: message.id, ...answer, reply, think })
  }, [command, activeId])
  /** Choosing the same emoji again takes it back. */
  function react(message: Message, emoji: string) {
    if (!active) return
    if (!looksLikeEmoji(emoji)) return onProblem(t('Choose a single emoji.'))
    run(mirror.react(active.id, message.id, message.reactions?.[USER] === emoji ? null : emoji))
  }
  /** After the open thread is gone, the main chat takes its place. */
  const leave = (id: string) => activeId === id && setActiveId(main?.id ?? null)
  function remove(chat: Chat) {
    run(mirror.remove(chat.id))
    leave(chat.id)
  }
  function archive(chat: Chat, archived: boolean) {
    run(mirror.archive(chat.id, archived))
    if (archived) leave(chat.id)
  }
  /** The main chat so far becomes a thread, and an empty one opens. */
  function startFresh() {
    if (!main) return
    const next = newId()
    run(mirror.fresh(main.id, next))
    setAwaited(next)
  }
  const [reporting, setReporting] = useState<string[]>([])
  /** Tells the main chat what came out of a thread. Resolves to false when it did not work. */
  async function report(chat: Chat) {
    setReporting((now) => [...now, chat.id])
    try {
      await mirror.report(chat.id)
      return true
    } catch (error) {
      onProblem((error as Error).message)
      return false
    } finally {
      setReporting((now) => now.filter((id) => id !== chat.id))
    }
  }

  return {
    chats, main, active, origin, look, setLook, create, blocked, line, turn: active ? turns[active.id] : undefined, inFlight, replying, reporting, asks, files, status, online, loaded,
    access,
    setAccess: (mode: Access) => (active ? run(mirror.access(active.id, mode)) : setFresh(mode)),
    canSetAccess: Boolean(status?.modes) && online !== false,
    job,
    setJob: (next: ChatJob | null) => (active ? run(mirror.pickModel(active.id, next)) : setFreshJob(next ?? undefined)),
    canSetJob: Boolean(status?.chatModels) && online !== false,
    open, send, retry, remove, archive, startFresh, report, edit, branch, continuesInCopy, loadPicture, answerChoice, react,
    /** Older servers have no reactions. */
    canReact: Boolean(status?.reactions),
    /** Older servers cannot change what was already sent. */
    canEdit: Boolean(status?.shared) && online !== false,
    stop: (chat: string) => run(mirror.stop(chat)),
    rename: (chat: string, title: string) => run(mirror.rename(chat, title)),
    keepName: (chat: string) => run(mirror.keepName(chat)),
    changeThread: (chat: string, look: ThreadLook) => run(mirror.changeThread(chat, look)),
    /** Older servers keep all threads on one level. */
    canNest: Boolean(status?.nested) && online !== false,
    nest: (chat: string, parent?: string) => run(mirror.nest(chat, parent)),
    arrange: (order: string[]) => run(mirror.arrange(order)),
    restore: (chat: Chat) => run(mirror.restore(chat)),
    // Someone may have answered on another device already; then the request disappears by itself.
    answer: (id: string, answer: Answer) => void command('answer', { id, answer }).catch((error: ApiError) => error.code !== 'conflict' && onProblem(error.message)),
  }
}
