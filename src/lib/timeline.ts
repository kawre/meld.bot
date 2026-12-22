import type { Member, Message, Part } from '../types.ts'

/** Po zakończeniu nikt już nie pracuje. */
const settled = (team: Member[]) =>
  team.map((member): Member => (member.state === 'working' ? { ...member, state: 'failed', text: 'Praca przerwana.' } : member))

const isWaiting = ({ role, delivery }: Message) => role === 'user' && !delivery

/** Składa zdarzenia jednej odpowiedzi w kolejne wiadomości. Oczekujące dopiski zawsze są na końcu. */
export function createTimeline(newId: () => string) {
  let tail: Message[] = []

  const place = (message: Message) => {
    const at = tail.findIndex(isWaiting)
    tail = at < 0 ? [...tail, message] : [...tail.slice(0, at), message, ...tail.slice(at)]
  }
  const swap = (old: Message, next: Message) => {
    tail = tail.map((message) => (message === old ? next : message))
  }
  /** Wiadomość agenta, która jeszcze rośnie. */
  const current = () => {
    const last = tail.filter((message) => !isWaiting(message)).at(-1)
    return last?.role === 'assistant' && !last.step && !last.team ? last : undefined
  }
  const say = (change: Partial<Message>) => place({ id: newId(), role: 'assistant', text: '', at: Date.now(), ...change })

  return {
    get tail() {
      return tail
    },
    /** Czy jest już właściwa odpowiedź, a nie tylko komunikaty z pracy. */
    get answered() {
      return Boolean(current()?.text)
    },
    add(message: Message) {
      tail = [...tail, message]
    },
    apply(part: Part) {
      const open = current()
      if (part.type === 'text') {
        if (open) swap(open, { ...open, text: open.text + part.text })
        else say({ text: part.text })
      } else if (part.type === 'step') {
        if (open) swap(open, { ...open, text: open.text.trim(), step: true })
      } else if (part.type === 'team') {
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
    finish(error?: string) {
      const missed = tail.filter(isWaiting)
      tail = tail
        .filter((message) => !isWaiting(message))
        .map((message) => (message.team ? { ...message, team: settled(message.team) } : message))
      const open = current()
      if (error && open) swap(open, { ...open, error })
      else if (error) say({ error })
      return { messages: tail, missed }
    },
  }
}
