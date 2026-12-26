import { shut, textOf } from './choice.js'
import { withReaction } from './reactions.js'
import { LIMITS } from './trail.js'

/** @typedef {import('../src/types.ts').Message} Message */

/** Once it is over, nobody is working any more. */
const settled = (team) => team.map((member) => (member.state === 'working' ? { ...member, state: 'failed', text: 'Work interrupted.' } : member))

const isGoing = ({ state }) => ['waiting', 'working'].includes(state)
const isLoading = ({ state }) => state === 'loading'
const isWaiting = ({ role, delivery }) => role === 'user' && !delivery

/**
 * Assembles pieces of one reply into consecutive messages. Pending follow-ups are always at the end.
 * A changed message is a new object, so the objects alone show what has changed.
 */
export function createTimeline({ newId, now }) {
  /** @type {Message[]} */
  let tail = []
  const held = new Map()
  const marks = new Set()

  const edge = () => tail.findLastIndex((message) => !isWaiting(message) && !message.choice) + 1
  const place = (message, at = edge()) => {
    tail = tail.toSpliced(at, 0, message)
  }
  const placeLast = (message) => {
    const at = tail.findIndex(isWaiting)
    place(message, at < 0 ? tail.length : at)
  }
  const swap = (old, next) => {
    tail = tail.map((message) => (message === old ? next : message))
  }
  /** The agent message that is still growing. */
  const current = () => {
    const last = tail[edge() - 1]
    return last?.role === 'assistant' && !last.step && !last.team && !last.files && !last.deeds ? last : undefined
  }
  /** Pictures shown one after another make one message. The reply being written stays last, so that it is not torn in two. */
  const hang = (picture) => {
    const open = current()
    const last = tail.slice(0, edge()).filter((message) => message !== open).at(-1)
    if (last?.role === 'assistant' && last.files && !last.text) return swap(last, { ...last, files: [...last.files, picture] })
    const message = { id: newId(), role: 'assistant', text: '', at: now(), files: [picture] }
    if (open) tail = tail.toSpliced(tail.indexOf(open), 0, message)
    else place(message)
  }
  const hangGroup = (files, text = '', at = now()) => {
    const open = current()
    const message = { id: newId(), role: 'assistant', text, at, files }
    if (open) tail = tail.toSpliced(tail.indexOf(open), 0, message)
    else place(message)
  }
  const join = (deed) => {
    const open = current()
    const last = tail.slice(0, edge()).filter((message) => message !== open).at(-1)
    if (last?.deeds && last.deeds.length < LIMITS.group) return swap(last, { ...last, deeds: [...last.deeds, deed] })
    const message = { id: newId(), role: 'assistant', text: '', at: now(), deeds: [deed] }
    if (open) tail = tail.toSpliced(tail.indexOf(open), 0, message)
    else place(message)
  }
  const say = (change) => place({ id: newId(), role: 'assistant', text: '', at: now(), ...change })

  return {
    get tail() {
      return tail
    },
    /** Without the message still being written: people see each one only once it is whole. */
    get whole() {
      const open = current()
      return open ? tail.filter((message) => message !== open) : tail
    },
    get writing() {
      return Boolean(current())
    },
    /** Whether there is a real reply yet, not just progress notes. A picture can be all of it. */
    get answered() {
      const last = tail.findLast((message) => !isWaiting(message) && !message.deeds)
      return Boolean(current()?.text || (last?.role === 'assistant' && (last.files || last.choice)))
    },
    /** Replaces messages. @param {(message: Message) => Message} next */
    change(next) {
      tail = tail.map(next)
    },
    choose(choice) {
      placeLast({ id: newId(), role: 'assistant', text: textOf(choice), at: now(), choice })
    },
    /** @param {Message} message */
    add(message) {
      tail = [...tail, message]
    },
    /** Puts a reaction on the latest follow-up the agent has read; false when there is none. */
    react(who, emoji) {
      const heard = tail.findLast(({ role, delivery }) => role === 'user' && delivery === 'received')
      if (heard) swap(heard, withReaction(heard, who, emoji))
      return Boolean(heard)
    },
    act({ marked, ...deed }) {
      const holder = tail.find(({ deeds }) => deeds?.some(({ id }) => id === deed.id))
      if (holder) swap(holder, { ...holder, deeds: holder.deeds.map((one) => (one.id === deed.id ? deed : one)) })
      else if (marked && !marks.has(deed.id)) held.set(deed.id, deed)
      else join(deed)
    },
    /** @param {import('./ports.js').Part} part */
    apply(part) {
      const open = current()
      if (typeof part === 'string') {
        if (open) swap(open, { ...open, text: open.text + part })
        else if (part) say({ text: part })
      } else if (part.step) {
        if (open) swap(open, { ...open, text: open.text.trim(), step: true })
      } else if (part.action) {
        marks.add(part.action)
        const deed = held.get(part.action)
        if (deed && held.delete(part.action)) join(deed)
      } else if (part.team) {
        const crew = tail.find(({ team }) => team)
        if (crew) swap(crew, { ...crew, team: part.team })
        else say({ team: part.team })
      } else if (part.pictures) {
        hangGroup(part.pictures, part.caption ?? '', part.at)
      } else if (part.picture) {
        const holder = part.was && tail.find(({ files }) => files?.includes(part.was))
        if (holder) swap(holder, { ...holder, files: holder.files.map((file) => (file === part.was ? part.picture : file)) })
        else hang(part.picture)
      } else {
        const message = tail.find(({ id }) => id === part.steered)
        if (!message) return
        tail = tail.filter((other) => other !== message)
        placeLast({ ...message, delivery: 'received' })
      }
    },
    /** Closes the reply. Returns it and the follow-ups the agent did not get to. */
    finish(problem) {
      for (const deed of held.values()) join(deed)
      held.clear()
      const missed = tail.filter(isWaiting)
      tail = tail
        .filter((message) => !isWaiting(message))
        .map((message) => (message.team ? { ...message, team: settled(message.team) } : message))
        .map((message) => (message.deeds?.some(isGoing) ? { ...message, deeds: message.deeds.map((deed) => (isGoing(deed) ? { ...deed, state: 'failed', ended: now() } : deed)) } : message))
        .map((message) => (message.files?.some(isLoading) ? { ...message, files: message.files.map((file) => (isLoading(file) ? { ...file, state: 'failed' } : file)) } : message))
      if (problem) tail = tail.map(shut)
      const open = tail.at(-1)?.choice ? undefined : current()
      if (problem && open) swap(open, { ...open, ...problem })
      else if (problem) placeLast({ id: newId(), role: 'assistant', text: '', at: now(), ...problem })
      return { messages: tail, missed }
    },
  }
}
