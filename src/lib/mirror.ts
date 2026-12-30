import { USER, withReaction } from '../../core/reactions.js'
import { titleOf } from '../../core/title.js'
import { t } from '../i18n/index.ts'
import type { Access, AdapterTask, AgentFile, Ask, Chat, ChatJob, FlowJob, HubEvent, Message, Status, Notice, TaskReference, ThreadLook, Turn } from '../types.ts'
import * as api from './api.ts'
import { createBoards } from './boards.ts'
import { parentFrom } from './threads.ts'

/** A message the server has not confirmed yet. Without `error` it is being sent. */
export type Unsent = { chat: string; agent?: string; message: Message; think: boolean; access?: Access; origin?: Chat['origin']; thread?: ThreadLook; job?: ChatJob; error?: string }

/** What the device remembers between runs. Without `store` this is data from before the shared server: so far only here. */
export type Cache = {
  chats: Chat[]
  /** The last known state, so that the app looks the same offline. */
  status?: Status
  store?: string
  seq: number
  origin: string
  unsent: Unsent[]
}

/** The device's storage. `save` gets everything and writes only the differences. */
export type Storage = { load(): Promise<Partial<Cache>>; save(cache: Cache): void }

type State = {
  chats: Chat[]
  turns: Record<string, Turn>
  asks: Ask[]
  jobs: FlowJob[]
  /** Tasks going on in other programs with coding agents. */
  tasks: AdapterTask[]
  references: TaskReference[]
  /** The agent's files; missing until the server sends them, and not kept on the device. */
  files?: Record<string, AgentFile[] | null>
  unsent: Unsent[]
  status: Status | null
  /** Null until the first connection attempt ends. */
  online: boolean | null
  /** The chats are here: from this device or from the server. */
  loaded: boolean
}

/** The server speaks up every 15 s; a longer silence is a broken connection. */
const SILENCE = 25_000
const FIRST_PAUSE = 500
const LAST_PAUSE = 10_000
const REPORT_PATIENCE = 150_000

export type Mirror = Awaited<ReturnType<typeof openMirror>>

/**
 * A mirror of the shared server on one device: shows its state live, or the last known one when offline.
 * It decides nothing by itself, only sends commands. The exception is messages that have not arrived yet.
 * It keeps to its own connection until the end, so after switching to another server it sends nothing there.
 */
export async function openMirror(storage: Storage, to = api.here) {
  const { origin } = to
  const command = <T = object>(name: string, body: object) => api.command<T>(name, body, to)
  const saved = await storage.load()
  const foreign = saved.store !== undefined && saved.origin !== origin
  const cached = foreign ? {} : saved
  let store = cached.store
  let seq = cached.seq ?? 0
  const restored = new Set<string>()
  const pending = (cached.unsent ?? []).map((item) => {
    if (restored.has(item.chat)) return { ...item, error: undefined }
    restored.add(item.chat)
    return { ...item, error: item.error || t('The message was not sent. Try again.') }
  })
  let state: State = {
    chats: cached.chats ?? [],
    turns: {},
    asks: [],
    jobs: [],
    tasks: [],
    references: [],
    unsent: pending,
    status: cached.status ?? null,
    online: null,
    loaded: cached.store !== undefined || Boolean(cached.chats?.length),
  }
  const listeners = new Set<() => void>()
  const noticed = new Set<(notice: Notice) => void>()
  /** Chats changed here before the server confirms it; null is a deleted one. We do not save them on the device. */
  const drafts = new Map<string, Chat | null>()
  const boards = createBoards(command, () => set({}))
  let shown = view()

  let closed = false
  function set(change: Partial<State>) {
    state = { ...state, ...change }
    shown = view()
    // The next mirror may have taken over the storage already, while this one only finishes what it started.
    if (closed) return
    if (change.chats || change.unsent || change.status) {
      const { chats, unsent, status } = state
      storage.save({ chats, store, seq, origin, unsent, status: status && !status.locked ? status : undefined })
    }
    for (const listener of listeners) listener()
  }
  function view() {
    const { asks, jobs, tasks, references, files, status, online, loaded } = state
    return { unsent: state.unsent, ...withUnsent({ ...state, chats: withDrafts(state.chats, drafts) }), asks, jobs, tasks, references, files, status, online, loaded, ...boards.read() }
  }

  // ── Connection ──

  let link: AbortController | null = null
  let lastSign = 0
  let wakeUp = () => {}
  const pause = (time: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, time)
      wakeUp = () => {
        clearTimeout(timer)
        resolve()
      }
    })

  async function refresh() {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), SILENCE)
    try {
      if (to.password && !api.isDeviceToken(to.password)) {
        try {
          const token = await api.connectDevice(to.password, to, controller.signal)
          if (token !== to.password) {
            to.password = token
            to.onToken?.(token)
          }
        } catch (error) {
          if (error instanceof api.ApiError && error.code === 'password') {
            const status: Status = { ready: false, editable: false, locked: true, protected: true, safe: false, rev: 0, provider: '', agents: {}, providers: [] }
            set({ status })
            return status
          }
          throw error
        }
      }
      const status = await api.getStatus(to, controller.signal)
      set({ status })
      return status
    } finally {
      clearTimeout(timer)
    }
  }

  /** Gives the server what was saved only here. The copy stays on the device. */
  async function adopt() {
    for (const chat of state.chats) {
      // Its workflow is not here, so there is nothing for it to stand beside.
      if (chat.workflow) continue
      await command('adopt', { chats: [chat] }).catch((error: api.ApiError) => {
        // A damaged chat must not hold up the others.
        if (error.code !== 'invalid') throw error
        console.error('Chat not migrated', chat.title)
      })
    }
  }

  function apply(event: HubEvent) {
    const chats = new Map(event.full ? [] : state.chats.map((chat) => [chat.id, chat]))
    for (const { from = 0, ...chat } of event.chats ?? []) {
      const before = chats.get(chat.id)?.messages ?? []
      if (before.length < from) {
        // A lost change: next time we take everything from the start.
        seq = -1
        throw new Error('Earlier messages are missing')
      }
      chats.set(chat.id, { ...chat, messages: [...before.slice(0, from), ...chat.messages] })
    }
    for (const id of event.removed ?? []) chats.delete(id)

    const turns = event.store ? {} : { ...state.turns }
    for (const [id, change] of Object.entries(event.turns ?? {})) {
      const tail = turns[id]?.tail ?? []
      // These come only when they have changed.
      const actions = change?.actions ?? turns[id]?.actions
      const feelings = change?.feelings ?? turns[id]?.feelings
      const doing = change?.doing ?? turns[id]?.doing
      const writing = change?.writing ?? turns[id]?.writing
      const rest = { ...(writing && { writing }), ...(actions && { actions }), ...(feelings && { feelings }), ...(doing && { doing }) }
      if (!change) delete turns[id]
      else if ('tail' in change) turns[id] = { accepted: change.accepted, tail: [...tail.slice(0, change.from), ...change.tail], ...rest }
      else {
        const last = tail.at(-1)!
        turns[id] = { accepted: change.accepted, tail: [...tail.slice(0, -1), { ...last, text: last.text + change.more }], ...rest }
      }
    }

    for (const { id } of event.chats ?? []) drafts.delete(id)
    for (const id of event.removed ?? []) drafts.delete(id)
    if (event.store) drafts.clear()

    const unsent = state.unsent.filter((item) => !arrived(item, chats.get(item.chat), turns[item.chat]))
    const confirmed = state.unsent.filter((item) => item.error && !unsent.includes(item))
    boards.apply(event)
    seq = event.seq
    store = event.store ?? store
    set({
      ...((event.chats || event.removed) && { chats: [...chats.values()] }),
      ...(event.turns && { turns }),
      ...(event.asks && { asks: event.asks }),
      ...((event.jobs || event.store) && { jobs: event.jobs ?? [] }),
      ...((event.tasks || event.store) && { tasks: event.tasks ?? [] }),
      ...((event.references || event.store) && { references: event.references ?? [] }),
      ...(event.files && { files: event.store ? event.files : { ...state.files, ...event.files } }),
      ...(unsent.length < state.unsent.length && { unsent }),
      online: true,
      loaded: true,
    })
    for (const item of confirmed) drain(item.chat)
    if (event.notice) for (const listener of noticed) listener(event.notice)
    if (event.status && !event.store) void refresh().catch(() => {})
  }

  async function follow() {
    const controller = new AbortController()
    link = controller
    lastSign = Date.now()
    const guard = setInterval(() => {
      if (Date.now() - lastSign > SILENCE) controller.abort()
    }, 5000)
    try {
      for await (const event of api.watch({ store, since: seq }, controller.signal, () => (lastSign = Date.now()), to)) {
        if (event.store && store && event.store !== store) {
          // There is a different database at the same address, so the previous one is gone. We hand over the copy instead of deleting it.
          store = undefined
          return
        }
        apply(event)
      }
    } finally {
      clearInterval(guard)
      controller.abort()
    }
  }

  let running = false
  async function connect() {
    if (running) return
    running = true
    let wait = FIRST_PAUSE
    while (running) {
      const started = Date.now()
      try {
        const { locked } = await refresh()
        if (!locked) {
          if (!store) await adopt()
          if (running) await follow()
        } else wait = LAST_PAUSE
      } catch {
        // We will try again; until then the last known state shows.
      }
      if (!running) break
      if (state.online !== false) set({ online: false })
      if (Date.now() - started > LAST_PAUSE) wait = FIRST_PAUSE
      await pause(wait)
      wait = Math.min(wait * 2, LAST_PAUSE)
    }
  }

  // ── Messages on their way ──

  const queues = new Map<string, Promise<unknown>>()
  const submitted = new WeakSet<Unsent>()

  /** Sends in order within a chat, so that a follow-up does not overtake the question. */
  function drain(chat: string) {
    if (queues.has(chat)) return
    const sent = Promise.resolve().then(async () => {
      try {
        while (true) {
          const item = state.unsent.find((one) => one.chat === chat && !submitted.has(one))
          if (!item || item.error) return
          const { agent, message: { id, text, files }, think, access, origin, thread, job } = item
          try {
            await command('send', { chat, agent, message: { id, text, files }, think, ...(access && { access }), ...(origin && { origin }), ...(thread && { thread }), ...(job && { job }), zone: Intl.DateTimeFormat().resolvedOptions().timeZone })
            submitted.add(item)
            // Usually an event from the server has done this already; what remains here are messages that arrived twice.
            if (arrived(item, state.chats.find((one) => one.id === chat), state.turns[chat])) {
              set({ unsent: state.unsent.filter((one) => one !== item) })
            }
          } catch (error) {
            if ((error as api.ApiError).code === 'password') void refresh().catch(() => {})
            if (!state.unsent.includes(item)) continue
            const reason = (error as Error).message || t('The message was not sent. Try again.')
            set({ unsent: state.unsent.map((one) => one === item ? { ...one, error: reason } : one) })
          }
        }
      } finally {
        queues.delete(chat)
      }
    })
    queues.set(chat, sent)
  }

  /** Shows the change right away and reverts it if the server does not accept it. */
  async function change(id: string, next: Chat | null, name: string, body = {}) {
    drafts.set(id, next)
    set({})
    try {
      await command(name, { chat: id, ...body })
    } catch (error) {
      if (drafts.get(id) === next) drafts.delete(id)
      set({})
      throw error
    }
  }
  const known = (id: string) => state.chats.find((chat) => chat.id === id)

  return {
    command,
    read: () => shown,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    onNotice(listener: (notice: Notice) => void) {
      noticed.add(listener)
      return () => void noticed.delete(listener)
    },
    start: () => void connect(),
    /** For good: no longer shows or saves anything. */
    close() {
      closed = true
      running = false
      link?.abort()
      wakeUp()
    },
    /** Back to the app or network: does not wait for the next attempt or for silence to be detected. */
    wake() {
      if (Date.now() - lastSign > SILENCE - 5000) link?.abort()
      wakeUp()
    },
    /** The state from the answer to saving settings. */
    setStatus(status: Status) {
      set({ status })
      if (status.locked) link?.abort()
      else wakeUp()
    },
    refresh: () => refresh().then(() => wakeUp(), () => {}),
    send(item: Unsent) {
      set({ unsent: [...state.unsent, item] })
      drain(item.chat)
    },
    /** Resends what did not arrive. Returns false when there was nothing. */
    resend(chat: string, id?: string) {
      const failed = state.unsent.find((one) => one.chat === chat && one.error)
      if (!failed || (id && failed.message.id !== id)) return false
      set({ unsent: state.unsent.map((one) => one === failed ? { ...one, error: undefined } : one) })
      drain(chat)
      return true
    },
    discard(chat: string, id: string) {
      const failed = state.unsent.find((one) => one.chat === chat && one.error)
      if (failed?.message.id !== id) return
      set({ unsent: state.unsent.filter((one) => one !== failed) })
      drain(chat)
    },
    /** Waits for messages on their way, so that a follow-up sent right before stopping does not start a new reply. */
    stop: (chat: string) => (queues.get(chat) ?? Promise.resolve()).then(() => command('stop', { chat })),
    /** Deletes a chat even if it never reached the server. */
    async remove(id: string) {
      const gone = known(id)
      if (gone) {
        // Those that hung under it move up at once, as they will on the server.
        const heirs = state.chats.flatMap((chat) => (chat.parent === id ? [{ ...(drafts.get(chat.id) ?? chat), parent: gone.parent }] : []))
        for (const heir of heirs) drafts.set(heir.id, heir)
        try {
          await change(id, null, 'remove')
        } catch (error) {
          for (const heir of heirs) if (drafts.get(heir.id) === heir) drafts.delete(heir.id)
          set({})
          throw error
        }
      }
      if (state.unsent.some(({ chat }) => chat === id)) set({ unsent: state.unsent.filter(({ chat }) => chat !== id) })
    },
    createWorkflow: boards.create,
    editWorkflow: boards.edit,
    removeWorkflow: boards.remove,
    runWorkflow: boards.run,
    stopRun: boards.stop,
    retryRun: boards.retry,
    writeWorkflow: boards.write,
    answerStep: boards.answer,
    saveSchedule: boards.saveSchedule,
    removeSchedule: boards.removeSchedule,
    restore: (chat: Chat) => change(chat.id, chat, 'restore'),
    /** The user's reaction to a finished message; null removes it. */
    async react(id: string, message: string, emoji: string | null) {
      // Built on an earlier change that is still on its way, so that neither disappears from the screen.
      const chat = drafts.get(id) ?? known(id)
      if (!chat) return
      const messages = chat.messages.map((one) => (one.id === message ? withReaction(one, USER, emoji) : one))
      await change(id, { ...chat, messages }, 'react', { message, emoji })
    },
    async rename(id: string, title: string) {
      const chat = known(id)
      if (chat) await change(id, { ...chat, title, renamed: undefined }, 'rename', { title })
    },
    async keepName(id: string) {
      const chat = known(id)
      if (chat) await change(id, { ...chat, renamed: undefined }, 'keep-name')
    },
    /** An empty thread that waits for the first message. */
    createThread: (id: string, thread: ThreadLook, origin?: Chat['origin'], job?: ChatJob) => command('thread-create', { chat: id, ...thread, ...(origin && { origin }), ...(job && { job }) }),
    async changeThread(id: string, thread: ThreadLook) {
      const chat = drafts.get(id) ?? known(id)
      if (chat) await change(id, { ...chat, ...thread }, 'thread-change', thread)
    },
    /** Hangs a thread, with everything under it, under another one; without `parent` right under the main chat. */
    async nest(id: string, parent?: string) {
      const chat = drafts.get(id) ?? known(id)
      if (chat) await change(id, { ...chat, parent }, 'thread-change', { parent: parent ?? null })
    },
    /** `order` has the ids of the threads on the list, from the top. */
    async arrange(order: string[]) {
      const moved = new Map(order.flatMap((id, place) => {
        const chat = drafts.get(id) ?? known(id)
        return chat && chat.place !== place ? [[id, { ...chat, place }] as const] : []
      }))
      if (moved.size === 0) return
      for (const [id, chat] of moved) drafts.set(id, chat)
      set({})
      try {
        await command('thread-order', { order })
      } catch (error) {
        for (const [id, chat] of moved) if (drafts.get(id) === chat) drafts.delete(id)
        set({})
        throw error
      }
    },
    async archive(id: string, archived: boolean) {
      const chat = drafts.get(id) ?? known(id)
      if (chat) await change(id, { ...chat, archived: archived || undefined, ...(archived && { unread: undefined }) }, 'archive', { archived })
    },
    /** The main chat becomes a thread; `next` is the empty one that takes its place. */
    fresh: (id: string, next: string) => command('start-fresh', { chat: id, next }),
    /** The outcome of a thread goes to the main chat. The model writes it, so this takes a while. */
    report: (id: string) => api.command<{ chat: string }>('report', { chat: id }, to, REPORT_PATIENCE),
    async access(id: string, mode: Access) {
      const chat = drafts.get(id) ?? known(id)
      if (chat) await change(id, { ...chat, access: mode }, 'access', { mode })
      else await command('access', { chat: id, mode })
    },
    async pickModel(id: string, job: ChatJob | null) {
      const chat = drafts.get(id) ?? known(id)
      if (chat) await change(id, { ...chat, job: job ?? undefined }, 'chat-model', { job })
      else await command('chat-model', { chat: id, job })
    },
  }
}

function withDrafts(chats: Chat[], drafts: Map<string, Chat | null>) {
  if (drafts.size === 0) return chats
  const all = new Map(chats.map((chat) => [chat.id, chat]))
  for (const [id, chat] of drafts) {
    if (chat) all.set(id, chat)
    else all.delete(id)
  }
  return [...all.values()]
}

const arrived = ({ message }: Unsent, chat?: Chat, turn?: Turn) => [chat?.messages, turn?.tail].some((all) => all?.some(({ id }) => id === message.id))

/** Adds messages that have not arrived yet to the server's state, in the shape they would have on the server. */
function withUnsent({ chats, turns, unsent }: State) {
  if (unsent.length === 0) return { chats, turns }
  const all = new Map(chats.map((chat) => [chat.id, chat]))
  const busy = { ...turns }
  const paused = new Set<string>()
  for (const { chat: id, agent, message, access, origin, thread, job, error } of unsent) {
    const chat = all.get(id) ?? {
      id, agent, updatedAt: message.at ?? 0, messages: [],
      title: titleOf(message),
      ...thread,
      ...(access && { access }),
      ...(origin && { origin, parent: parentFrom(all.get(origin.chat)) }),
      ...(job && { job }),
    }
    const turn = busy[id]
    if (error) paused.add(id)
    const shown: Message = error ? { ...message, delivery: 'failed' } : message
    if (turn) {
      busy[id] = { ...turn, tail: [...turn.tail, shown] }
      if (!all.has(id)) all.set(id, chat)
      continue
    }
    const problem: Message[] = error ? [{ id: `${message.id}-error`, role: 'assistant', text: '', error }] : []
    // Another failed message does not repeat the notice.
    const before = error ? chat.messages.filter((one) => !one.id.endsWith('-error')) : chat.messages
    all.set(id, { ...chat, updatedAt: Math.max(chat.updatedAt, message.at ?? 0), messages: [...before, shown, ...problem] })
    if (!paused.has(id)) busy[id] = { accepted: false, tail: [] }
  }
  return { chats: [...all.values()], turns: busy }
}
