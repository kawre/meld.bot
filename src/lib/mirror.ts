import type { Ask, Chat, HubEvent, Message, Status, Turn, Versioned } from '../types.ts'
import * as api from './api.ts'

/** Wiadomość, której serwer jeszcze nie potwierdził. Bez `error` właśnie się wysyła. */
export type Unsent = { chat: string; agent?: string; message: Message; think: boolean; error?: string }

/** Co urządzenie pamięta między uruchomieniami. Bez `store` to dane sprzed wspólnego serwera: jeszcze tylko tutaj. */
export type Cache = {
  chats: Chat[]
  layout?: unknown
  /** Ostatni znany stan, żeby agenci byli widoczni także bez połączenia. */
  status?: Status
  store?: string
  seq: number
  origin: string
  unsent: Unsent[]
}

/** Pamięć urządzenia. `save` dostaje całość, a zapisuje tylko różnice. */
export type Storage = { load(): Promise<Partial<Cache>>; save(cache: Cache): void }

type State = {
  chats: Chat[]
  turns: Record<string, Turn>
  layout: Versioned<unknown>
  asks: Ask[]
  unsent: Unsent[]
  status: Status | null
  /** Null, zanim skończy się pierwsza próba połączenia. */
  online: boolean | null
}

type Edit = (layout: unknown) => unknown

/** Serwer odzywa się co 15 s; dłuższa cisza to zerwane połączenie. */
const SILENCE = 25_000
const FIRST_PAUSE = 500
const LAST_PAUSE = 10_000

export type Mirror = Awaited<ReturnType<typeof openMirror>>

/**
 * Lustro wspólnego serwera na jednym urządzeniu: pokazuje jego stan na żywo, a bez połączenia ostatni znany.
 * Samo niczego nie rozstrzyga, tylko wysyła polecenia. Wyjątkiem są wiadomości, które jeszcze nie doszły.
 * Do końca trzyma się swojego połączenia, więc po przejściu na inny serwer nic do niego nie wyśle.
 */
export async function openMirror(storage: Storage, to = api.here) {
  const { origin } = to
  const command = <T = object>(name: string, body: object) => api.command<T>(name, body, to)
  const saved = await storage.load()
  const foreign = saved.store !== undefined && saved.origin !== origin
  const cached = foreign ? {} : saved
  let store = cached.store
  let seq = cached.seq ?? 0
  let state: State = {
    chats: cached.chats ?? [],
    turns: {},
    layout: { rev: 0, data: cached.layout },
    asks: [],
    unsent: (cached.unsent ?? []).map((item) => ({ ...item, error: item.error ?? 'Wiadomość nie została wysłana. Ponów.' })),
    status: cached.status ?? null,
    online: null,
  }
  const listeners = new Set<() => void>()
  /** Rozmowy zmienione tutaj, zanim potwierdzi to serwer; null to usunięta. Nie zapisujemy ich na urządzeniu. */
  const drafts = new Map<string, Chat | null>()
  /** Zmiany układu, których serwer jeszcze nie przyjął. */
  let edits: Edit[] = []
  let shown = view()

  let closed = false
  function set(change: Partial<State>) {
    state = { ...state, ...change }
    shown = view()
    // Pamięć mogło już przejąć następne lustro, a to tylko kończy to, co zaczęło.
    if (closed) return
    if (change.chats || change.layout || change.unsent || change.status) {
      const { chats, unsent, layout: { data: layout }, status } = state
      storage.save({ chats, layout, store, seq, origin, unsent, status: status && !status.locked ? status : undefined })
    }
    for (const listener of listeners) listener()
  }
  function view() {
    const { asks, status, online } = state
    const layout = edits.reduce<unknown>((data, edit) => edit(data), state.layout.data)
    return { ...withUnsent({ ...state, chats: withDrafts(state.chats, drafts) }), layout, asks, status, online }
  }

  // ── Połączenie ──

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
    const status = await api.getStatus(to)
    set({ status })
    return status
  }

  /** Oddaje serwerowi to, co było zapisane tylko tutaj. Kopia zostaje na urządzeniu. */
  async function adopt() {
    for (const chat of state.chats) {
      await command('adopt', { chats: [chat] }).catch((error: api.ApiError) => {
        // Uszkodzona rozmowa nie może zatrzymać pozostałych.
        if (error.code !== 'invalid') throw error
        console.error('Nie przeniesiono rozmowy', chat.title)
      })
    }
    if (state.layout.data) await command('adopt', { layout: state.layout.data })
  }

  function apply(event: HubEvent) {
    const chats = new Map(event.full ? [] : state.chats.map((chat) => [chat.id, chat]))
    for (const { from = 0, ...chat } of event.chats ?? []) {
      const before = chats.get(chat.id)?.messages ?? []
      if (before.length < from) {
        // Zgubiona zmiana: następnym razem bierzemy wszystko od początku.
        seq = -1
        throw new Error('Brakuje wcześniejszych wiadomości')
      }
      chats.set(chat.id, { ...chat, messages: [...before.slice(0, from), ...chat.messages] })
    }
    for (const id of event.removed ?? []) chats.delete(id)

    const turns = event.store ? {} : { ...state.turns }
    for (const [id, change] of Object.entries(event.turns ?? {})) {
      const tail = turns[id]?.tail ?? []
      if (!change) delete turns[id]
      else if ('tail' in change) turns[id] = { accepted: change.accepted, tail: [...tail.slice(0, change.from), ...change.tail] }
      else {
        const last = tail.at(-1)!
        turns[id] = { accepted: change.accepted, tail: [...tail.slice(0, -1), { ...last, text: last.text + change.more }] }
      }
    }

    for (const { id } of event.chats ?? []) drafts.delete(id)
    for (const id of event.removed ?? []) drafts.delete(id)
    if (event.store) drafts.clear()

    const { layout } = event
    // W trakcie własnej zmiany nowy układ przyniesie dopiero odpowiedź na nią.
    if (layout && edits.length > 0) later = layout
    const unsent = state.unsent.filter((item) => !arrived(item, chats.get(item.chat), turns[item.chat]))
    seq = event.seq
    store = event.store ?? store
    set({
      ...((event.chats || event.removed) && { chats: [...chats.values()] }),
      ...(event.turns && { turns }),
      ...(layout && edits.length === 0 && { layout }),
      ...(event.asks && { asks: event.asks }),
      ...(unsent.length < state.unsent.length && { unsent }),
      online: true,
    })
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
          // Pod tym samym adresem jest inna baza, czyli poprzednia przepadła. Oddajemy kopię, zamiast ją kasować.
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
        // Spróbujemy ponownie; do tego czasu widać ostatni znany stan.
      }
      if (!running) break
      if (state.online !== false) set({ online: false })
      if (Date.now() - started > LAST_PAUSE) wait = FIRST_PAUSE
      await pause(wait)
      wait = Math.min(wait * 2, LAST_PAUSE)
    }
  }

  // ── Wiadomości w drodze ──

  const queues = new Map<string, Promise<unknown>>()
  const patch = (id: string, change: Partial<Unsent>) =>
    set({ unsent: state.unsent.map((item) => (item.message.id === id ? { ...item, ...change } : item)) })

  /** Wysyła po kolei w obrębie rozmowy, żeby dopisek nie wyprzedził pytania. */
  function post({ chat, agent, message, think }: Unsent) {
    const { id, text, files } = message
    const sent = (queues.get(chat) ?? Promise.resolve()).then(async () => {
      try {
        await command('send', { chat, agent, message: { id, text, files }, think })
        // Zwykle robi to już zdarzenie z serwera; tu zostają wiadomości, które doszły dwa razy.
        const unsent = state.unsent.filter((item) => !arrived(item, state.chats.find((one) => one.id === item.chat), state.turns[item.chat]))
        if (unsent.length < state.unsent.length) set({ unsent })
      } catch (error) {
        patch(id, { error: (error as Error).message })
        if ((error as api.ApiError).code === 'password') void refresh().catch(() => {})
      }
    })
    queues.set(chat, sent)
  }

  /** Pokazuje zmianę od razu, a gdy serwer jej nie przyjmie, cofa ją. */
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

  // ── Układ panelu ──

  let arranging: Promise<void> | null = null
  let later: Versioned<unknown> | null = null
  /** Nanosi zmiany po jednej. Gdy ktoś był szybszy, powtarza ją na nowszym układzie. */
  async function saveEdits() {
    try {
      while (edits.length > 0) {
        const { rev, data } = state.layout
        const { saved, layout } = await command<{ saved: boolean; layout: Versioned<unknown> }>('layout', { base: rev, data: edits[0](data) })
        if (saved) edits = edits.slice(1)
        set({ layout: edits.length === 0 && later && later.rev > layout.rev ? later : layout })
      }
    } catch (error) {
      edits = []
      set(later ? { layout: later } : {})
      throw error
    } finally {
      arranging = later = null
    }
  }

  return {
    command,
    read: () => shown,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    start: () => void connect(),
    /** Na zawsze: nic już nie pokazuje ani nie zapisuje. */
    close() {
      closed = true
      running = false
      link?.abort()
      wakeUp()
    },
    /** Powrót do aplikacji albo sieci: nie czeka na następną próbę ani na wykrycie ciszy. */
    wake() {
      if (Date.now() - lastSign > SILENCE - 5000) link?.abort()
      if (state.online === false) set({ online: null })
      wakeUp()
    },
    /** Stan z odpowiedzi na zapis ustawień. */
    setStatus(status: Status) {
      set({ status })
      if (status.locked) link?.abort()
      else wakeUp()
    },
    refresh: () => refresh().then(() => wakeUp(), () => {}),
    send(item: Unsent) {
      // Wcześniejsze nieudane idą razem z nową, w tej samej kolejności.
      const failed = state.unsent.filter(({ chat, error }) => chat === item.chat && error)
      set({ unsent: [...state.unsent.map((one) => (failed.includes(one) ? { ...one, error: undefined } : one)), item] })
      for (const one of [...failed, item]) post(one)
    },
    /** Wysyła ponownie to, co nie doszło. Oddaje false, gdy nie było czego. */
    resend(chat: string) {
      const failed = state.unsent.filter((item) => item.chat === chat && item.error)
      set({ unsent: state.unsent.map((one) => (failed.includes(one) ? { ...one, error: undefined } : one)) })
      failed.forEach(post)
      return failed.length > 0
    },
    /** Czeka na wiadomości w drodze, żeby dopisek wysłany tuż przed zatrzymaniem nie zaczął nowej odpowiedzi. */
    stop: (chat: string) => (queues.get(chat) ?? Promise.resolve()).then(() => command('stop', { chat })),
    /** Usuwa rozmowę także wtedy, gdy nigdy nie dotarła na serwer. */
    async remove(id: string) {
      if (known(id)) await change(id, null, 'remove')
      if (state.unsent.some(({ chat }) => chat === id)) set({ unsent: state.unsent.filter(({ chat }) => chat !== id) })
    },
    restore: (chat: Chat) => change(chat.id, chat, 'restore'),
    async rename(id: string, title: string) {
      const chat = known(id)
      if (chat) await change(id, { ...chat, title }, 'rename', { title })
    },
    arrange(edit: Edit) {
      edits = [...edits, edit]
      set({})
      return (arranging ??= saveEdits())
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

/** Dokłada do stanu serwera wiadomości, które jeszcze nie doszły, w takim kształcie, jaki miałyby na serwerze. */
function withUnsent({ chats, turns, unsent }: State) {
  if (unsent.length === 0) return { chats, turns }
  const all = new Map(chats.map((chat) => [chat.id, chat]))
  const busy = { ...turns }
  for (const { chat: id, agent, message, error } of unsent) {
    const chat = all.get(id) ?? {
      id, agent, updatedAt: message.at ?? 0, messages: [],
      title: (message.text || message.files![0].name).replace(/\s+/g, ' ').slice(0, 80),
    }
    const turn = busy[id]
    const shown: Message = error ? { ...message, delivery: 'failed' } : message
    if (turn) {
      busy[id] = { ...turn, tail: [...turn.tail, shown] }
      if (!all.has(id)) all.set(id, chat)
      continue
    }
    const problem: Message[] = error ? [{ id: `${message.id}-blad`, role: 'assistant', text: '', error }] : []
    // Kolejna nieudana wiadomość nie powtarza komunikatu.
    const before = error ? chat.messages.filter((one) => !one.id.endsWith('-blad')) : chat.messages
    all.set(id, { ...chat, updatedAt: Math.max(chat.updatedAt, message.at ?? 0), messages: [...before, shown, ...problem] })
    if (!error) busy[id] = { accepted: false, tail: [] }
  }
  return { chats: [...all.values()], turns: busy }
}
