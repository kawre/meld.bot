// The state shared by all devices: the main chat, its threads, replies in progress and permission requests.
// Only this object changes it, one step at a time, and devices receive the differences.
import { readMessages } from './chat.js'
import { answered, isOpen, readAnswer, readSaved as readSavedChoice, reopen, shut, wordsOf } from './choice.js'
import { readEmoji } from './emoji.js'
import { NEWS } from './background.js'
import { EDITOR } from './flow.js'
import { LEAD } from './former.js'
import { isWider, MODES, modeOf } from './guard.js'
import { dressed, iconFor, readLook } from './marks.js'
import { noticeFace } from './appearance.js'
import { createNotices } from './notices.js'
import { loadPicture, readSavedPicture } from './pictures.js'
import { ChatError } from './ports.js'
import { papersIn } from './papers.js'
import { keepReactions, tell, USER, withReaction } from './reactions.js'
import { startRun } from './run.js'
import { MAIN_TITLE, MAX_OUTCOME, noteFor, noteForPassed, noteForTask, noteOf, readOrigin, sumUp, THREAD } from './threads.js'
import { isUnnamed, titleOf, topicOf } from './title.js'
import { above } from './tree.js'
import { readDeeds } from './trail.js'

const KEEP_REMOVED = 60 * 60 * 1000
const COMING = 'coming'
const NESTED = 'nested'
const ID = /^[\w-]{1,64}$/
const invalid = () => new ChatError('invalid', 'Invalid data.')
const moved = () => new ChatError('conflict', 'This chat has already moved on, on another device.')
const nameFrom = (title) => typeof title === 'string' && title.replace(/\s+/g, ' ').trim().slice(0, 80)

/**
 * @param {object} ports
 * @param {ReturnType<import('./chat.js').createChat>} ports.chat
 * @param {import('./ports.js').Store} ports.store
 * @param {ReturnType<import('./asks.js').createAsks>} ports.asks
 * @param {ReturnType<import('./papers.js').createPapers>} [ports.papers]
 * @param {ReturnType<import('./files.js').createFiles>} [ports.files]
 * @param {import('./ports.js').Pictures} [ports.pictures]
 * @param {ReturnType<import('./flows.js').createFlows>} [ports.flows]
 * @param {ReturnType<import('./scheduler.js').createScheduler>} [ports.schedules]
 * @param {ReturnType<import('./adapters.js').createAdapters>} [ports.adapters]
 * @param {ReturnType<import('./memory.js').createMemory>} [ports.memory]
 */
export function createHub({ chat, store, asks, papers, media, files, pictures, flows, flowTools, schedules, adapters, memory, recall, noticePause, newId = () => crypto.randomUUID(), now = Date.now }) {
  /** A deleted chat leaves a trace, so that it also disappears from devices that were off. */
  const rows = new Map()
  const runs = new Map()
  const requests = new Map()
  const queued = new Map()
  const waiting = new Map()
  /** Replies in progress, in the form devices already have (`shown`) and the newest one (`turns`). */
  const turns = new Map()
  const shown = new Map()
  /** Chats in the form devices already have. */
  const sent = new Map()
  const listeners = new Set()
  const reporting = new Set()
  const over = new AbortController()
  let closed = false
  let seq = 0

  for (const row of store.readChats()) {
    rows.set(row.id, row)
    seq = Math.max(seq, row.rev)
  }
  let coming = store.readDoc(COMING) ?? {}
  for (const { chat, removed } of [...rows.values()]) {
    if (!chat || removed) continue
    const missing = (coming[chat.id] ?? []).filter(({ id }) => !chat.messages.some((message) => message.id === id))
    // The previous run ended in the middle of a reply.
    if (missing.length > 0 || isDangling(chat)) write(settle(chat, newId(), missing))
  }
  if (Object.keys(coming).length > 0) keepComing({})
  // A crash could have come between saving a workflow and the chat beside it.
  for (const { chat } of [...rows.values()]) if (chat?.workflow && !flows?.list.some(({ id }) => id === chat.workflow) && !rows.get(chat.id).removed) write(chat, now())
  for (const workflow of flows?.list ?? []) if (!rows.has(workflow.chat)) write(besideChat(workflow, now()))
  for (const { chat, removed } of [...rows.values()]) if (chat?.workflow && !removed && chat.agent !== EDITOR) write({ ...chat, agent: EDITOR })
  settleFormer(write)
  nameByTopic(write)
  keepMain(write)
  nestOpened(write)
  for (const { chat, removed } of [...rows.values()].sort((a, b) => (b.chat?.updatedAt ?? 0) - (a.chat?.updatedAt ?? 0))) if (chat && dress(chat) !== chat) write(dress(chat), removed)
  for (const [id, { chat }] of rows) sent.set(id, chat)
  purge()

  /** A chat with a former agent goes on with the only one there is; the old name stays with it. */
  function ours(chat) {
    if (!chat.agent || [LEAD, EDITOR].includes(chat.agent)) return chat
    const name = chat.former ?? formerName(chat.agent)
    return { ...chat, agent: LEAD, ...(name && { former: name }) }
  }
  function formerName(agent) {
    return chat.status().former?.[agent]
  }
  /**
   * The latest talk with each former agent takes its place on the side, and an agent the user made gives it its purpose.
   * Older ones go to the archive, unless the user named them. The latest is written last, so that an interrupted start can be repeated.
   */
  function settleFormer(put) {
    const waiting = [...rows.values()].filter(({ chat }) => chat && ours(chat) !== chat).sort((a, b) => a.chat.updatedAt - b.chat.updatedAt)
    for (const [at, { chat: old, removed }] of waiting.entries()) {
      const latest = !removed && !waiting.slice(at + 1).some(({ chat, removed }) => !removed && chat.agent === old.agent)
      const custom = latest && chat.made?.(old.agent)
      put({
        ...ours(old),
        ...(custom && !old.named && { title: topicOf(custom.role) ?? old.title }),
        ...(custom?.role && { goal: custom.role }),
        ...(!latest && !old.named && { archived: true }),
      }, removed)
    }
  }
  function nameByTopic(put) {
    for (const { chat, removed } of [...rows.values()]) {
      if (!chat?.former || !isThread(chat) || chat.title !== chat.former) continue
      const { named, ...rest } = chat
      const topic = topicOf(chat.goal)
      if (topic && !isAgentName(topic)) put(renamedTo(rest, topic), removed)
      else if (named) put(rest, removed)
    }
  }
  function isAgentName(title) {
    return Object.values(chat.status().former ?? {}).some((name) => name.toLowerCase() === title.toLowerCase())
  }
  const isProvisional = (chat) => isUnnamed(chat) || (chat.former !== undefined && [chat.former, topicOf(chat.goal)].includes(chat.title))
  function threads() {
    return [...rows.values()].flatMap(({ chat, removed }) => (chat && !removed && isThread(chat) ? [chat] : []))
  }
  function dress(chat) {
    return isThread(chat) ? dressed(chat, threads().filter(({ id }) => id !== chat.id)) : chat
  }
  /** There is always exactly one main chat. The first one is the latest conversation with the agent itself. */
  function keepMain(put) {
    const all = [...rows.values()].flatMap(({ chat, removed }) => (chat && !removed && !chat.workflow ? [chat] : []))
    const [first, ...others] = all.filter(({ main }) => main).sort((a, b) => b.updatedAt - a.updatedAt)
    for (const { main: _, ...chat } of others) put(chat)
    if (first) return
    const [last, ...older] = all.filter(({ former, archived, origin }) => !former && !archived && !origin).sort((a, b) => b.updatedAt - a.updatedAt)
    for (const chat of older) if (!chat.named) put({ ...chat, archived: true })
    put(last ? { ...last, main: true } : blank(newId()))
  }
  /** Threads opened from other threads before there was a tree take their place in it, once: later the user may have moved them. */
  function nestOpened(put) {
    if (store.readDoc(NESTED)) return
    for (const { chat, removed } of [...rows.values()]) {
      if (!chat?.origin || !isThread(chat) || !openedInThread(chat)) continue
      const parent = parentFor(chat.id, chat.origin.chat)
      if (parent) put({ ...chat, parent }, removed)
    }
    store.writeDoc(NESTED, true)
  }
  /** The thread a new one hangs under; none under the main chat, beside a board or when it would close a circle. */
  function parentFor(id, wanted) {
    const parent = wanted && find(wanted)
    return parent && isThread(parent) && wanted !== id && !above(wanted, find).includes(id) ? wanted : undefined
  }
  function blank(id) {
    return { id, agent: LEAD, main: true, title: MAIN_TITLE, updatedAt: 0, messages: [] }
  }
  const mainChat = () => [...rows.values()].find(({ chat, removed }) => chat?.main && !removed).chat

  /** What has changed since the last send. */
  let dirty = null
  function touch(part, id) {
    if (!dirty) {
      dirty = { chats: new Set(), turns: new Set(), files: new Set() }
      queueMicrotask(flush)
    }
    if (id === undefined) dirty[part] = true
    else dirty[part].add(id)
  }
  /** Changes from the same moment are sent together, so no intermediate state flashes on the screen. */
  function flush() {
    if (!dirty) return
    const { chats, turns: moved, ...rest } = dirty
    dirty = null
    const event = { seq }
    const touched = [...chats].map((id) => rows.get(id))
    if (touched.length > 0) {
      event.chats = touched.filter(({ removed }) => !removed).map(({ id, chat }) => trim(sent.get(id), chat))
      event.removed = touched.filter(({ removed }) => removed).map(({ id }) => id)
      for (const { id, chat, removed } of touched) sent.set(id, removed ? null : chat)
    }
    const changes = [...moved].flatMap((id) => {
      const before = shown.get(id)
      const after = turns.get(id)
      if (before === after) return []
      if (after) shown.set(id, after)
      else shown.delete(id)
      return [[id, after ? difference(before, after) : null]]
    })
    if (changes.length > 0) event.turns = Object.fromEntries(changes)
    if (rest.asks) event.asks = asks.list
    if (rest.status) event.status = true
    if (rest.flows) Object.assign(event, flows.changes())
    if (rest.jobs) event.jobs = flowTools.jobs
    if (rest.schedules) event.schedules = schedules.list
    if (rest.tasks) event.tasks = adapters.tasks
    if (rest.references) event.references = adapters.references
    if (rest.files.size > 0) event.files = files.lists(rest.files)
    for (const listener of listeners) listener(event)
  }
  const notices = createNotices({
    find: (id) => find(id), asks, pause: noticePause,
    tell(notice) {
      const about = find(notice.chat)
      const face = about && (isThread(about)
        ? { icon: about.icon, color: about.color }
        : noticeFace(about.workflow ? EDITOR : LEAD, chat.appearance?.()))
      if (face) notice.face = face
      flush()
      for (const listener of listeners) listener({ seq, notice })
    },
  })
  asks.onChange = () => {
    touch('asks')
    notices.asked()
  }
  if (files) files.onChange = (agent) => touch('files', agent)
  if (flows) flows.onChange = () => touch('flows')
  if (flowTools) flowTools.onChange = () => touch('jobs')
  if (schedules) schedules.onChange = () => touch('schedules')
  if (adapters) {
    adapters.onChange = () => touch('tasks')
    adapters.onReferences = () => touch('references')
  }

  function keepComing(next) {
    store.writeDoc(COMING, next)
    coming = next
  }
  const expect = (id, message) => keepComing({ ...coming, [id]: [...(coming[id] ?? []), message] })
  function write(chat, removed = null) {
    const row = { id: chat.id, rev: ++seq, removed, chat }
    store.writeChat(row)
    rows.set(row.id, row)
    return row
  }
  function save(chat, removed) {
    const next = dress(chat)
    write(recall ? { ...next, filled: recall.filled(next.id, next.messages) } : next, removed)
    touch('chats', chat.id)
  }
  function purge() {
    const dropped = new Set()
    const droppedImages = new Set()
    const droppedChats = new Set()
    for (const row of rows.values()) {
      if (!row.removed || !row.chat || row.removed > now() - KEEP_REMOVED) continue
      for (const id of papersIn(row.chat.messages)) dropped.add(id)
      for (const id of imagesIn(row.chat.messages)) droppedImages.add(id)
      droppedChats.add(row.id)
      recall?.forget(row.id)
      memory?.forget(row.id)
      const empty = { ...row, chat: null }
      store.writeChat(empty)
      rows.set(row.id, empty)
    }
    const kept = [...rows.values()].flatMap(({ chat }) => chat?.messages ?? [])
    const coming = [...turns.values()].flatMap(({ tail }) => tail)
    papers?.sweep(new Set(papersIn([...kept, ...coming])), dropped)
    media?.sweep(new Set(imagesIn([...kept, ...coming])), droppedImages, droppedChats)
  }

  function find(id) {
    const row = rows.get(id)
    return row && !row.removed ? row.chat : null
  }
  memory?.resume([...rows.values()].flatMap(({ chat, removed }) => (chat && !removed ? [chat] : [])), (id, title) => void nameByAgent(id, title, true))
  /** Also deleted ones, which may still come back. */
  const hangingUnder = (parent) => [...rows.values()].filter(({ chat }) => chat?.parent === parent).map(({ id }) => id)
  function hang(id, to) {
    const { chat: { parent: _, ...chat }, removed } = rows.get(id)
    save({ ...chat, ...under(to) }, removed)
  }
  function get(id) {
    const chat = find(id)
    if (!chat) throw new ChatError('not-found', 'This chat no longer exists. It may have been deleted on another device.')
    return chat
  }

  /** Saves one reaction to a saved message; false when there is no such message. Nothing else about the chat changes. */
  function react(id, message, who, emoji) {
    const chat = get(id)
    const at = chat.messages.findIndex((other) => other.id === message)
    if (at < 0) return false
    const next = withReaction(chat.messages[at], who, emoji)
    if (next !== chat.messages[at]) save({ ...chat, messages: chat.messages.with(at, next) })
    return true
  }

  function nameByAgent(id, title, first) {
    const chat = find(id)
    if (!chat || chat.main || chat.named || (first && !isProvisional(chat))) return false
    const next = nameFrom(title)
    if (isAgentName(next)) return false
    if (next !== chat.title) save(renamedTo(chat, next))
    return true
  }

  function renamedTo({ renamed, ...chat }, title) {
    const from = renamed?.from ?? chat.title
    const noticed = title !== from && (renamed || (chat.messages.length > 0 && !isUnnamed(chat)))
    return { ...titled(chat, title), ...(noticed && { renamed: { from, at: now() } }) }
  }

  function alter(id, next) {
    runs.get(id)?.change(next)
    const chat = get(id)
    const messages = chat.messages.map(next)
    if (messages.some((message, at) => message !== chat.messages[at])) save({ ...chat, messages })
  }
  function say(id, next, think, settle, { agent, access, origin, thread, job } = {}) {
    const run = runs.get(id)
    if (run) {
      expect(id, next)
      memory?.cancel(id)
      alter(id, settle)
      const before = [...get(id).messages, next]
      const told = tell(before)
      if (told !== before) save({ ...get(id), messages: told.slice(0, -1) })
      return run.steer(told.at(-1))
    }
    if (rows.has(id)) get(id)
    const chat = find(id) ?? { id, agent, title: titleOf(next), messages: [], ...thread, ...(origin && { origin, ...under(parentFor(id, origin.chat)) }), ...(job && { job }), ...(access && access !== 'normal' && { access }) }
    const text = chat.messages.length === 0 && chat.origin?.text
    const messages = tell([...chat.messages.map(settle), text ? { ...next, note: noteFor(text, find(chat.origin.chat)) } : next])
    notices.read(id)
    save({ ...here(heard(read(noticed(chat)))), messages, updatedAt: now() })
    answer(id, messages, Boolean(think))
  }

  const goingOn = (id) => [...(flowTools?.going?.(id) ?? []), ...(adapters?.going?.(id) ?? [])]
  function answer(id, history, think, weight) {
    memory?.cancel(id)
    let next
    const before = goingOn(id)
    const { id: asked, by } = history.at(-1)
    const source = history.findLast((one) => one.role === 'user' && ![EDITOR, NEWS, THREAD].includes(one.by))
    const passed = source?.by === LEAD && source.thread !== undefined
    const lent = passed || (by !== undefined && by !== EDITOR && by !== NEWS)
    const run = startRun({
      access() {
        const mode = passed && source.strict ? 'ask' : modeOf(find(id))
        return lent && mode === 'full' ? 'normal' : mode
      },
      chat, id, agent: get(id).agent, main: Boolean(get(id).main), goal: get(id).goal, local: Boolean(get(id).local), job: get(id).job, history, think, newId, now,
      view: recall && ((messages) => recall.view(id, messages)),
      onTitle: (title, first) => nameByAgent(id, title, first),
      onNext(message) {
        next = message
      },
      onReaction: (message, who, emoji) => void react(id, message, who, emoji),
      onChange(turn) {
        turns.set(id, turn)
        touch('turns', id)
      },
    })
    runs.set(id, run)
    void run.done.then((outcome) => {
      if (!outcome || runs.get(id) !== run) return
      const { messages, again, notify } = outcome
      const step = weight === 'step' || goingOn(id).some((job) => !before.includes(job))
      const inner = by !== undefined && Boolean(find(id)?.workflow)
      const quiet = weight !== 'urgent' && (inner || (notify ? notify === 'no' : step))
      const saved = finish(id, messages, again ? {} : { asked, next, quiet })
      if (!again) {
        recall?.note(id, () => save(get(id)))
        return memory?.note(get(id))
      }
      const told = tell(saved)
      if (told !== saved) save({ ...get(id), messages: told })
      answer(id, told, think)
    })
  }
  function finish(id, messages, { asked, next, quiet = false } = {}) {
    runs.delete(id)
    turns.delete(id)
    touch('turns', id)
    const before = get(id)
    const chat = { ...before, messages: keepReactions(before.messages, messages), updatedAt: now(), ...(asked && unreadSince(before, messages, asked)), ...(next && !isOpen(messages.at(-1)?.choice) && { next }) }
    try {
      save(chat)
      if (coming[id]) {
        const { [id]: _, ...others } = coming
        keepComing({ ...others, ...(waiting.has(id) && { [id]: waiting.get(id) }) })
      }
    } catch (error) {
      // E.g. the disk is full: the reply stays in memory and is saved with the next change.
      console.error(error)
      rows.set(id, { id, rev: ++seq, removed: null, chat })
      touch('chats', id)
    }
    if (asked) notices.reply(id, quiet)
    const answered = requests.get(id)
    requests.delete(id)
    answered?.(chat.messages)
    queueMicrotask(() => proceed(id))
    return chat.messages
  }
  function proceed(id) {
    if (runs.has(id)) return
    const list = queued.get(id)
    if (!list) return
    const next = list.shift()
    if (list.length === 0) queued.delete(id)
    next?.()
  }
  function inTurn(id, start) {
    if (runs.has(id) || queued.get(id)?.length > 0) queued.set(id, [...(queued.get(id) ?? []), start])
    else start()
  }
  function post(id, message, before = get(id).messages, weight) {
    const chat = get(id)
    const messages = tell([...before, { id: newId(), role: 'user', at: now(), ...message }])
    save({ ...here(heard(chat)), messages, updatedAt: now() })
    answer(id, messages, false, weight)
    return messages.at(-1).id
  }
  function takeWaiting(id, message) {
    const list = waiting.get(id) ?? []
    const rest = list.filter((one) => one !== message)
    if (rest.length > 0) waiting.set(id, rest)
    else waiting.delete(id)
    return rest.length < list.length
  }
  /** A copy knows what the original has already remembered and noted down. */
  function carry(from, to) {
    recall?.copy(from, to)
    if (recall) save(get(to))
    memory?.copy(from, to, get(to).messages)
    adapters?.copy?.(from, to)
  }
  function stop(id, reason) {
    const run = runs.get(id)
    if (run) finish(id, run.stop(reason))
  }

  return {
    /** Everything the device does not have yet. After that, events from `subscribe` are enough. */
    snapshot(known, since) {
      flush()
      const full = known !== store.id || !(since >= 0 && since <= seq)
      const fresh = [...rows.values()].filter(({ rev, removed }) => (full ? !removed : rev > since))
      return {
        store: store.id,
        seq,
        full,
        chats: fresh.filter(({ removed }) => !removed).map(({ chat }) => chat),
        removed: fresh.filter(({ removed }) => removed).map(({ id }) => id),
        turns: Object.fromEntries([...shown].map(([id, turn]) => [id, { ...turn, from: 0 }])),
        asks: asks.list,
        ...(files && { files: files.lists() }),
        ...(flows && { workflows: flows.list, runs: flows.runs }),
        ...(flowTools && { jobs: flowTools.jobs }),
        ...(schedules && { schedules: schedules.list }),
        ...(adapters && { tasks: adapters.tasks, references: adapters.references }),
        status: true,
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Chats without what was said in them, for the agent. `replies` are the places a copy can end at. */
    titles: () => [...rows.values()].flatMap(({ id, removed, chat }) => (chat && !chat.workflow ? [{
      id, title: chat.title, main: Boolean(chat.main), archived: Boolean(chat.archived), named: Boolean(chat.named), updatedAt: chat.updatedAt, removed: Boolean(removed), working: runs.has(id), ...(chat.former && { former: chat.former }), ...(chat.job && { job: chat.job }), ...(waiting.has(id) && { waiting: waiting.get(id).length }),
      ...(isThread(chat) && { icon: chat.icon, color: chat.color, goal: chat.goal, place: chat.place, parent: chat.parent, local: Boolean(chat.local) }),
      replies: chat.messages.filter(({ role, text, step, team }) => role === 'assistant' && text && !step && !team).map((message) => message.id),
    }] : [])),
    /** Files in a chat, oldest first, with those of the reply in progress. Pictures that are not here yet are left out. */
    filesOf: (id) => [...get(id).messages, ...(turns.get(id)?.tail ?? [])].flatMap(({ role, files = [] }) =>
      files.filter(({ data, image }) => data || image).map(({ name, kind, data, image }) => ({ name, kind, data, ...(image && { image }), from: role === 'user' ? 'user' : 'agent' }))),
    has: (id) => Boolean(find(id)),
    look: (id) => find(id) ?? null,
    /** Whether anyone is working without waiting for permission. */
    get working() {
      return (runs.size > 0 || Boolean(flows?.working)) && asks.list.length === 0
    },

    /** An empty thread that waits for the user's first message. It hangs under the thread it was opened from, unless `parent` says otherwise. */
    create({ chat: id, origin: given, job: raw, parent, ...look }) {
      const thread = readThread(look)
      const job = raw && chat.readJob(raw)
      const origin = readOrigin(given)
      if (!ID.test(id) || !thread.title) throw invalid()
      if (rows.has(id)) return
      save({ id, agent: LEAD, ...thread, ...(origin && { origin }), ...under(parentFor(id, parent === undefined ? origin?.chat : parent)), ...(job && { job }), updatedAt: now(), messages: [] })
    },
    /** A thread the agent opens and names when the user wants it. With a `task` it starts the work there itself, never more freely than in the chat it comes from. */
    begin({ task, ...thread }) {
      const { chat: id } = thread
      if (rows.has(id)) return
      this.create(thread)
      const { named: _, access: __, ...chat } = get(id)
      const { origin } = chat
      save(lessFree({ ...chat, access: find(origin?.chat)?.access }))
      if (!task) return
      const from = find(origin?.chat)
      post(id, { by: LEAD, text: task, note: noteForTask(origin?.text, from) })
    },
    pass({ chat: id, from, task }) {
      const thread = get(id)
      const source = get(from)
      if (!isThread(thread) || id === from || typeof task !== 'string' || !task) throw invalid()
      const opening = thread.messages.length === 0 && thread.origin?.text
      const note = [opening && noteFor(opening, find(thread.origin.chat)), noteForPassed(source)].filter(Boolean).join('\n\n')
      const message = { id: newId(), role: 'user', by: LEAD, thread: from, text: task, note, ...(modeOf(source) === 'ask' && { strict: true }) }
      const kept = { ...message, at: now() }
      waiting.set(id, [...(waiting.get(id) ?? []), kept])
      expect(id, kept)
      inTurn(id, () => {
        try {
          if (takeWaiting(id, kept) && find(id)) return void post(id, message)
        } catch (error) {
          console.error(error)
        }
        queueMicrotask(() => proceed(id))
      })
    },
    /** A new question or, during a reply, a follow-up. A repeated request changes nothing. */
    send({ chat: id, agent, message, think, access, origin, thread, job, safe = true }) {
      if (!ID.test(id) || !ID.test(message?.id)) throw invalid()
      const [{ text, files }] = readMessages([{ ...message, role: 'user' }])
      if (!text && files.length === 0) throw invalid()
      const same = (other) => other.id === message.id
      const known = find(id)
      if (known?.messages.some(same) || turns.get(id)?.tail.some(same)) return
      const next = { id: message.id, role: 'user', text, at: now(), ...(files.length > 0 && { files: papers?.check(files) ?? files }) }
      if (!known && access !== undefined) checkMode(access, 'normal', safe)
      say(id, next, think, shut, { agent: agent === EDITOR ? EDITOR : LEAD, access, ...(!known && { origin: readOrigin(origin), thread: readThread(thread), job: job && agent !== EDITOR ? chat.readJob(job) : undefined }) })
    },
    choose({ chat: id, message, picked, other, reply, think }) {
      if (!ID.test(reply)) throw invalid()
      const all = [...get(id).messages, ...(turns.get(id)?.tail ?? [])]
      const choice = all.find((one) => one.id === message)?.choice
      if (!choice) throw moved()
      if (choice.answer?.message === reply) return
      if (choice.answer) throw new ChatError('conflict', 'This choice has already been answered.')
      if (choice.closed) throw new ChatError('conflict', 'This choice is no longer open.')
      if (all.some((one) => one.id === reply)) throw invalid()
      const given = readAnswer(choice, { picked, other })
      say(id, { id: reply, role: 'user', text: wordsOf(choice, given), at: now() }, think, answered(message, { ...given, message: reply }))
    },
    /** Asks in the name of the agent and waits for the whole answer. */
    request({ chat: id, ...rest }, message = () => rest) {
      get(id)
      return new Promise((resolve, reject) => inTurn(id, () => {
        try {
          const asked = post(id, message())
          requests.set(id, (messages) => {
            const { text, error } = messages.slice(messages.findIndex((one) => one.id === asked) + 1).findLast(({ role, deeds }) => role === 'assistant' && !deeds) ?? { text: '', error: 'It was stopped.' }
            resolve({ text, ...(error && { error }) })
          })
        } catch (error) {
          reject(error)
          queueMicrotask(() => proceed(id))
        }
      }))
    },
    wake({ chat: id, message, weight, ...said }) {
      return new Promise((resolve) => {
        if (closed) return
        const skip = (read) => {
          resolve(read)
          queueMicrotask(() => proceed(id))
        }
        inTurn(id, () => {
          const chat = find(id)
          if (!chat) return skip(true)
          const at = message === undefined ? -1 : chat.messages.findIndex((one) => one.id === message)
          if (at >= 0 && chat.messages.slice(at).some(({ role, delivery }) => role === 'user' && delivery === 'received')) return skip(true)
          try {
            const posted = post(id, { ...said, ...(message && { id: message }) }, without(chat.messages, at), weight)
            requests.set(id, (messages) => {
              if (!closed) resolve(messages.find((one) => one.id === posted)?.delivery !== 'failed')
            })
          } catch (error) {
            console.error(error)
            skip(false)
          }
        })
      })
    },
    bring({ chat: id, message, by, text, note, said, thread }) {
      return new Promise((resolve) => {
        if (closed) return
        inTurn(id, () => {
          let read = true
          try {
            const chat = find(id)
            if (chat && !chat.messages.some((one) => one.id === message)) {
              const at = now()
              const messages = [...chat.messages, { id: message, role: 'user', by, text, note, ...(thread && { thread }), at, delivery: 'received' }, { id: newId(), role: 'assistant', text: said, at }]
              save({ ...here(heard(chat)), messages, updatedAt: at, ...unreadSince(chat, messages, message) })
              notices.reply(id)
            }
          } catch (error) {
            console.error(error)
            read = false
          }
          resolve(read)
          queueMicrotask(() => proceed(id))
        })
      })
    },
    show({ chat: id, picture, pictures, caption = '', at = now() }) {
      const files = pictures ?? (picture ? [picture] : [])
      if (files.length === 0) return
      const chat = get(id)
      const run = runs.get(id)
      const text = typeof caption === 'string' ? caption : ''
      if (run) {
        expect(id, { id: newId(), role: 'assistant', text, at, files })
        return run.show(files, text, at)
      }
      const shown = { id: newId(), role: 'assistant', text, at, files }
      const messages = [...chat.messages, shown]
      save({ ...here(chat), messages, updatedAt: now(), ...unreadSince(chat, messages, shown.id) })
      notices.reply(id)
    },
    wakesInRow(id) {
      const { messages } = get(id)
      const last = messages.findLastIndex(({ role, by, thread }) => role === 'user' && (!by || (by === LEAD && thread)))
      return messages.slice(last + 1).filter(({ role, by }) => role === 'user' && [NEWS, EDITOR].includes(by)).length
    },
    /** `after` is the last message the user sees: two devices will not retry at once. */
    retry({ chat: id, after, think }) {
      const chat = get(id)
      if (runs.has(id) || chat.messages.at(-1)?.id !== after) throw moved()
      const last = chat.messages.findLastIndex(({ role }) => role === 'user')
      if (last < 0) throw invalid()
      const messages = tell([...chat.messages.slice(0, last), ask(chat.messages[last])])
      save({ ...heard(read(chat)), messages })
      answer(id, messages, Boolean(think))
    },
    /**
     * Asks the last question again with a new text. An earlier one continues in a copy under the id `copy`, so that nothing
     * said after it is lost. A repeated request changes nothing.
     */
    edit({ chat: id, message, next, copy, think }) {
      if (!ID.test(next?.id) || (copy !== undefined && !ID.test(copy))) throw invalid()
      const chat = get(id)
      if (copy ? rows.has(copy) : chat.messages.some((other) => other.id === next.id)) return
      const at = chat.messages.findIndex((other) => other.id === message)
      const last = chat.messages.findLastIndex(({ role }) => role === 'user')
      if (chat.messages[at]?.role !== 'user' || (!copy && (runs.has(id) || at !== last))) throw moved()
      const [{ text }] = readMessages([{ role: 'user', text: next.text }])
      const old = chat.messages[at]
      if (!text.trim() && !old.files) throw invalid()
      // Reactions belonged to the old words.
      const { reactions: _, heard: __, ...said } = ask(old)
      const question = { ...said, id: next.id, text, at: now() }
      const messages = tell([...reopen(chat.messages.slice(0, at)).map(shut), question])
      // A chat named after its first question follows the question.
      const title = at === 0 && isUnnamed(chat) ? titleOf(question) : chat.title
      const rest = here(heard(read(copy ? copyOf(chat, old.id) : chat)))
      save({ ...rest, id: copy ?? id, title, messages, updatedAt: now() })
      if (copy) carry(id, copy)
      answer(copy ?? id, messages, Boolean(think))
    },
    /** A thread with a copy of the chat up to the given reply, to take it in another direction. */
    branch({ chat: id, after, copy }) {
      if (!ID.test(copy)) throw invalid()
      if (rows.has(copy)) return
      const chat = lessFree(copyOf(here(heard(read(get(id)))), after))
      const at = chat.messages.findIndex((other) => other.id === after)
      if (chat.messages[at]?.role !== 'assistant') throw moved()
      const messages = reopen(chat.messages.slice(0, at + 1))
      const first = messages.find(({ role, by }) => role === 'user' && !by)
      save({ ...chat, id: copy, title: get(id).main && first ? titleOf(first) : chat.title, messages, updatedAt: now() })
      carry(id, copy)
    },
    /** The main chat becomes a thread and an empty one takes its place. A repeated request changes nothing. */
    fresh({ chat: id, next }) {
      if (!ID.test(next)) throw invalid()
      if (rows.has(next)) return
      const { main, ...chat } = get(id)
      if (!main) throw moved()
      const first = chat.messages.find(({ role, by }) => role === 'user' && !by)
      if (chat.messages.length === 0) return
      save({ ...chat, title: chat.title === MAIN_TITLE && first ? titleOf(first) : chat.title })
      save({ ...blank(next), ...(chat.job && { job: chat.job }) })
    },
    archive({ chat: id, archived }) {
      const chat = get(id)
      if (chat.main || chat.workflow || typeof archived !== 'boolean') throw invalid()
      if (archived) save({ ...read(chat), archived })
      else save(here(chat))
    },
    /** Tells the main chat what came out of a thread: in the given words or, without them, in a summary by the model. */
    async report({ chat: id, text }) {
      const thread = get(id)
      if (thread.main || thread.workflow || (text !== undefined && typeof text !== 'string')) throw invalid()
      if (reporting.has(id)) throw new ChatError('conflict', 'This thread is already being summed up.')
      reporting.add(id)
      try {
        const said = text?.trim().slice(0, MAX_OUTCOME) || await sumUp({ chat, thread, ...(recall?.view(id, thread.messages) ?? { messages: thread.messages }) }, over.signal)
        const { title } = find(id) ?? thread
        const main = mainChat().id
        void this.bring({ chat: main, message: newId(), by: THREAD, thread: id, text: title, note: noteOf(title), said })
        return { chat: main }
      } finally {
        reporting.delete(id)
      }
    },
    /** Loads a picture from an agent after the user's tap. Meanwhile the chat may have moved on, so the message is looked up again. */
    async picture({ chat: id, message, index }) {
      const find = () => [...get(id).messages, ...(turns.get(id)?.tail ?? [])].find((one) => one.id === message)?.files?.[index]
      const file = find()
      // Another device was faster.
      if (file?.data) return
      if (!file?.url || !pictures) throw moved()
      const picture = await loadPicture(pictures, file)
      if (find()?.url !== file.url) return
      alter(id, (one) => (one.id === message ? { ...one, files: one.files.with(index, picture) } : one))
    },
    stop: ({ chat }) => stop(chat),
    /** The user's reaction to a finished message; null removes it. A repeated request changes nothing. */
    react({ chat: id, message, emoji }) {
      const value = emoji === null ? null : readEmoji(emoji)
      if (value === null && emoji !== null) throw new ChatError('invalid', 'Choose a single emoji.')
      if (!react(id, message, USER, value)) throw moved()
    },
    rename({ chat: id, title }) {
      const name = nameFrom(title)
      if (!name || get(id).main) throw invalid()
      const { former, ...chat } = noticed(get(id))
      save({ ...titled(chat, name), ...(former && former !== name && { former }), named: true })
    },
    keepName({ chat: id }) {
      save(noticed(get(id)))
    },
    /** The name, icon, colour and purpose of a thread, and the one it hangs under; null is right under the main chat. An omitted part stays unchanged. */
    change({ chat: id, parent, ...look }) {
      const chat = get(id)
      const next = readThread(look)
      if (!isThread(chat)) throw invalid()
      if (parent && parentFor(id, parent) !== parent) throw new ChatError('conflict', 'A thread can only go under another thread, and not under one of its own.')
      const { parent: before, ...rest } = next.title ? noticed(chat) : chat
      save({ ...rest, ...next, ...under(parent === undefined ? before : parent) })
      if (next.local !== undefined && Boolean(chat.local) !== next.local) memory?.keep(get(id))
    },
    /** The user's own order of threads. Those not named keep theirs after the named ones. */
    arrange({ order }) {
      if (!Array.isArray(order) || !order.every((id) => ID.test(id))) throw invalid()
      const placeOf = ({ id, place = Infinity }) => (order.includes(id) ? order.indexOf(id) : order.length + place)
      for (const [place, chat] of threads().sort((a, b) => placeOf(a) - placeOf(b)).entries()) if (chat.place !== place) save({ ...chat, place })
    },
    access({ chat: id, mode }, safe = true) {
      const { access: _, ...chat } = get(id)
      checkMode(mode, modeOf(get(id)), safe)
      if (mode !== modeOf(get(id))) save({ ...chat, ...(mode !== 'normal' && { access: mode }) })
    },
    pickModel({ chat: id, job }) {
      const { job: _, ...rest } = get(id)
      if (rest.workflow) throw invalid()
      save({ ...rest, ...(job !== null && { job: chat.readJob(job) }) })
    },
    read({ chat: id }) {
      const chat = get(id)
      notices.read(id)
      if (chat.unread) save(read(chat))
    },
    seen({ asks: ids }) {
      if (!Array.isArray(ids)) throw invalid()
      notices.seen(ids)
    },
    remove({ chat: id }) {
      if (find(id)?.workflow) throw new ChatError('conflict', 'This chat belongs to a workflow. Remove the workflow instead.')
      if (find(id)?.main) throw new ChatError('conflict', 'The main chat always stays. You can start it afresh instead.')
      memory?.drop(id)
      stop(id)
      if (waiting.delete(id)) {
        const { [id]: _, ...others } = coming
        keepComing(others)
      }
      const chat = find(id)
      if (chat) {
        const heirs = hangingUnder(id)
        for (const heir of heirs) hang(heir, chat.parent)
        save({ ...chat, ...(heirs.length > 0 && { heirs }) }, now())
      }
      purge()
    },
    /** The threads that hung under it come back too, unless the user has moved them since. */
    restore({ chat: id }) {
      const row = rows.get(id)
      if (!row?.chat || (row.removed && row.chat.workflow)) throw new ChatError('not-found', 'This chat can no longer be restored.')
      const { main: _, heirs = [], ...chat } = row.chat
      if (!row.removed) return
      save(chat)
      for (const heir of heirs) if (rows.get(heir)?.chat && rows.get(heir).chat.parent === chat.parent) hang(heir, id)
    },
    /** A workflow and the chat beside it come and go together. */
    addWorkflow({ id, name }) {
      const workflow = flows.create({ id, name })
      const { chat } = workflow
      if (!find(chat)) save(besideChat(workflow, now()))
      // The first message was faster.
      else if (!get(chat).workflow) save({ ...get(chat), agent: EDITOR, workflow: id })
      return { workflow }
    },
    removeWorkflow({ id }) {
      const chat = flows.list.find((one) => one.id === id)?.chat
      flows.remove({ id })
      schedules?.remove({ kind: 'workflow', id })
      if (!find(chat)) return
      stop(chat)
      save(find(chat), now())
      purge()
    },
    /** Accepts chats once saved only on the device. Known ones are left alone, so this can be repeated. */
    adopt({ chats = [] }) {
      if (!Array.isArray(chats)) throw invalid()
      for (const chat of chats.map((raw) => ours(readChat(raw, newId())))) if (!rows.has(chat.id)) save(chat)
    },
    approve({ id, answer }) {
      if (!asks.answer(id, answer)) throw new ChatError('conflict', 'Someone has already answered this request.')
    },
    async enterToken({ id, value }) {
      if (!(await asks.enter(id, value))) throw new ChatError('conflict', 'Someone has already answered this request.')
    },
    configure(change) {
      chat.configure(change)
      touch('status')
    },
    assign(team) {
      chat.assign(team)
      touch('status')
    },
    share(change) {
      chat.share(change)
      touch('status')
    },
    refresh: () => touch('status'),

    /** Aborts the work and saves what has been produced so far. */
    close() {
      closed = true
      over.abort()
      notices.close()
      memory?.close()
      recall?.close()
      schedules?.close()
      queued.clear()
      for (const id of [...runs.keys()]) stop(id, 'Work was interrupted because Meldbot was closed.')
      flows?.close()
      flush()
      // An empty end marker: devices then reconnect, already to the next server.
      for (const listener of listeners) listener(null)
      listeners.clear()
      store.close()
    },
  }
}

const imagesIn = (messages) => messages.flatMap(({ files }) => files ?? []).filter(({ image }) => typeof image === 'string').map(({ image }) => image)

/** A reply cut off along with the program: nothing follows the question, not even a note that it was stopped. */
const isDangling = ({ messages }) => {
  const last = messages.at(-1)
  return last?.role === 'user' && !['failed', 'cancelled'].includes(last.delivery)
}
const settle = (chat, id, missing = []) => ({
  ...chat,
  messages: [
    ...(isDangling(chat) ? [...chat.messages.slice(0, -1), { ...chat.messages.at(-1), delivery: 'failed' }] : chat.messages),
    ...missing.map((message) => (message.role === 'user' ? { ...message, delivery: 'failed' } : message)),
    { id, role: 'assistant', text: '', error: 'Meldbot was closed during the reply. Try again.' },
  ],
})
function without(messages, at) {
  if (at < 0) return messages
  const { role, text, error, files } = messages[at + 1] ?? {}
  return messages.toSpliced(at, role === 'assistant' && error && !text && !files ? 2 : 1)
}
/** The chat beside a board. It has a name already, so agents do not give it one. */
const besideChat = ({ id, chat, name }, at) => ({ id: chat, agent: EDITOR, title: name, named: true, workflow: id, updatedAt: at, messages: [] })
/** A thread whose icon says nothing yet gets one with its new name. */
const titled = (chat, title) => ({ ...chat, title, ...(chat.icon === 'chat' && { icon: iconFor(title) }) })
const isThread = ({ main, workflow }) => !main && !workflow
const under = (parent) => (parent ? { parent } : {})
/** Its first message says what it was opened from. A copy of a chat is no part of it. */
const openedInThread = ({ origin, messages }) => !(origin.message && !origin.text) && /^\[From Meldbot: (?:the user|you) opened this thread (?:yourself )?from the chat /.test(messages[0]?.note ?? '')
/** A copy is always a thread, also of the main chat or of one from beside a board. */
const copyOf = ({ workflow: _, main: __, color: ___, place: ____, renamed: _____, ...chat }, message) => ({ ...chat, agent: LEAD, origin: { chat: chat.id, message } })
/** Anything new brings an archived thread back. */
const here = ({ archived: _, ...chat }) => chat
const lessFree = ({ access, ...chat }) => ({ ...chat, ...(access === 'ask' && { access }) })
function readThread({ title, local, ...look } = {}) {
  const name = title === undefined ? undefined : nameFrom(title)
  if (name === '' || name === false) throw invalid()
  if (local !== undefined && typeof local !== 'boolean') throw invalid()
  return { ...(name && { title: name, named: true }), ...(local !== undefined && { local }), ...readLook(look) }
}
function checkMode(mode, before, safe) {
  if (!MODES.includes(mode)) throw invalid()
  if (isWider(mode, before) && !safe) throw new ChatError('forbidden', 'This network is not encrypted, so allow it in the app on your computer.')
}
/** A suggestion holds only until the user says something. */
const heard = ({ next: _, ...chat }) => chat
const noticed = ({ renamed: _, ...chat }) => chat
const read = ({ unread: _, unreadFrom: __, ...chat }) => chat
function unreadSince(before, messages, asked) {
  const placeOf = (id) => messages.findIndex((message) => message.id === id)
  const said = messages.findLastIndex(({ role, by }) => role === 'user' && !by)
  const earlier = before.unread ? placeOf(before.unreadFrom) : -1
  const from = messages[earlier > said ? earlier : Math.max(placeOf(asked), said + 1)]?.id
  return { unread: true, ...(from && { unreadFrom: from }) }
}
/** A question asked again has no receipt yet. */
const ask = ({ delivery: _, ...message }) => message

/** The chat without the messages devices already have. */
function trim(before, chat) {
  const old = before?.messages ?? []
  let from = 0
  while (from < old.length && old[from] === chat.messages[from]) from++
  return { ...chat, from, messages: chat.messages.slice(from) }
}

/** The smallest change. */
function difference(before, { accepted, tail, writing, actions, feelings, doing }) {
  const base = {
    accepted,
    ...(writing !== before?.writing && { writing: Boolean(writing) }),
    ...(actions !== before?.actions && { actions: actions ?? [] }),
    ...(feelings !== before?.feelings && { feelings: feelings ?? {} }),
    ...(doing !== before?.doing && { doing: doing ?? {} }),
  }
  const old = before?.tail ?? []
  let from = 0
  while (from < old.length && old[from] === tail[from]) from++
  const grown = from === old.length - 1 && from === tail.length - 1
  if (grown && tail[from].text.startsWith(old[from].text) && same(old[from], tail[from])) {
    return { ...base, more: tail[from].text.slice(old[from].text.length) }
  }
  return { ...base, from, tail: tail.slice(from) }
}
function same(a, b) {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (key !== 'text' && !Object.is(a[key], b[key])) return false
  }
  return true
}

/** A chat from a device: only known fields are taken. */
function readChat(raw, spare) {
  const { id, agent, title, named, updatedAt, unread, unreadFrom, archived, messages } = raw ?? {}
  if (!ID.test(id) || typeof title !== 'string' || !Array.isArray(messages)) throw invalid()
  const chat = {
    id,
    ...(ID.test(agent ?? '') && { agent }),
    title: title.slice(0, 80),
    ...(named === true && { named }),
    ...(archived === true && { archived }),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
    ...(unread === true && { unread, ...(typeof unreadFrom === 'string' && { unreadFrom }) }),
    ...(raw.access === 'ask' && { access: 'ask' }),
    messages: messages.map(readSaved),
  }
  return isDangling(chat) ? settle(chat, spare) : chat
}
function readFile({ name, kind, data, pages, missed, ...rest }) {
  const file = { name: String(name), kind: ['image', 'pdf'].includes(kind) ? kind : 'text', data: String(data ?? '') }
  if (kind === 'image') return { ...file, ...readSavedPicture(rest) }
  return kind === 'pdf' ? { ...file, pages: Number(pages) || 1, ...(typeof missed === 'string' && { missed }) } : file
}
function readSaved({ id, role, text, at, by, files, delivery, step, team, deeds, error, reactions, heard, note, choice }) {
  if (typeof id !== 'string' || !['user', 'assistant'].includes(role) || typeof text !== 'string') throw invalid()
  const emojis = Object.entries(Object(reactions)).flatMap(([who, emoji]) => (ID.test(who) && readEmoji(emoji) ? [[who, readEmoji(emoji)]] : []))
  const asked = role === 'assistant' && choice ? readSavedChoice(choice) : undefined
  return {
    id, role, text,
    ...(asked && { choice: asked }),
    ...(emojis.length > 0 && { reactions: Object.fromEntries(emojis) }),
    ...(readEmoji(heard) && { heard: readEmoji(heard) }),
    ...(typeof note === 'string' && { note: note.slice(0, 4000) }),
    ...(Number.isFinite(at) && { at }),
    ...(ID.test(by ?? '') && { by }),
    ...(Array.isArray(files) && { files: files.map(readFile) }),
    ...(['received', 'failed', 'cancelled'].includes(delivery) && { delivery }),
    ...(step === true && { step }),
    ...(Array.isArray(team) && { team }),
    ...(Array.isArray(deeds) && { deeds: readDeeds(deeds) }),
    ...(typeof error === 'string' && { error }),
  }
}
