/** @typedef {import('../src/types.ts').Message} Message */

/** Po zakończeniu nikt już nie pracuje. */
const settled = (team) => team.map((member) => (member.state === 'working' ? { ...member, state: 'failed', text: 'Praca przerwana.' } : member))

const isWaiting = ({ role, delivery }) => role === 'user' && !delivery

/**
 * Składa fragmenty jednej odpowiedzi w kolejne wiadomości. Oczekujące dopiski zawsze są na końcu.
 * Zmieniona wiadomość to nowy obiekt, więc po samych obiektach widać, co się zmieniło.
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
  /** Wiadomość agenta, która jeszcze rośnie. */
  const current = () => {
    const last = tail.filter((message) => !isWaiting(message)).at(-1)
    return last?.role === 'assistant' && !last.step && !last.team ? last : undefined
  }
  const say = (change) => place({ id: newId(), role: 'assistant', text: '', at: now(), ...change })

  return {
    get tail() {
      return tail
    },
    /** Czy jest już właściwa odpowiedź, a nie tylko komunikaty z pracy. */
    get answered() {
      return Boolean(current()?.text)
    },
    /** @param {Message} message */
    add(message) {
      tail = [...tail, message]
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
    /** Zamyka odpowiedź. Oddaje ją i dopiski, których agent już nie zdążył uwzględnić. */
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
