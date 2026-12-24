import { withReaction } from './reactions.js'

/** @typedef {import('../src/types.ts').Message} Message */

/** Once it is over, nobody is working any more. */
const settled = (team) => team.map((member) => (member.state === 'working' ? { ...member, state: 'failed', text: 'Work interrupted.' } : member))

const isWaiting = ({ role, delivery }) => role === 'user' && !delivery

/**
 * Assembles pieces of one reply into consecutive messages. Pending follow-ups are always at the end.
 * A changed message is a new object, so the objects alone show what has changed.
 */
export function createTimeline({ newId, now }) {
  /** @type {Message[]} */
  let tail = []

  const place = (message) => {
    const at = tail.findIndex(isWaiting)
    tail = at < 0 ? [...tail, message] : [...tail.slice(0, at), message, ...tail.slice(at)]
  }
  const swap = (old, next) => {
    tail = tail.map((message) => (message === old ? next : message))
  }
  /** The agent message that is still growing. */
  const current = () => {
    const last = tail.filter((message) => !isWaiting(message)).at(-1)
    return last?.role === 'assistant' && !last.step && !last.team ? last : undefined
  }
  const say = (change) => place({ id: newId(), role: 'assistant', text: '', at: now(), ...change })

  return {
    get tail() {
      return tail
    },
    /** Whether there is a real reply yet, not just progress notes. */
    get answered() {
      return Boolean(current()?.text)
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
    /** @param {import('./ports.js').Part} part */
    apply(part) {
      const open = current()
      if (typeof part === 'string') {
        if (open) swap(open, { ...open, text: open.text + part })
        else say({ text: part })
      } else if (part.step) {
        if (open) swap(open, { ...open, text: open.text.trim(), step: true })
      } else if (part.team) {
        const crew = tail.find(({ team }) => team)
        if (crew) swap(crew, { ...crew, team: part.team })
        else say({ team: part.team })
      } else {
        const message = tail.find(({ id }) => id === part.steered)
        if (!message) return
        tail = tail.filter((other) => other !== message)
        place({ ...message, delivery: 'received' })
      }
    },
    /** Closes the reply. Returns it and the follow-ups the agent did not get to. */
    finish(problem) {
      const missed = tail.filter(isWaiting)
      tail = tail
        .filter((message) => !isWaiting(message))
        .map((message) => (message.team ? { ...message, team: settled(message.team) } : message))
      const open = current()
      if (problem && open) swap(open, { ...open, ...problem })
      else if (problem) say(problem)
      return { messages: tail, missed }
    },
  }
}
