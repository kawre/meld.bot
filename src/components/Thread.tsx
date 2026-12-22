import { Check, CheckCheck, ChevronRight, CircleAlert, Clock3, Copy, RotateCw, Square } from 'lucide-react'
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Chat, Member, Message, Turn } from '../types'
import { Files } from './Files'
import { agentOf, useAgent, useAgents } from '../lib/agents'
import { Avatar, useReducedMotion } from './Agents'
import { Companion } from './Companion'

const HOUR = 3600e3

function stamp(time: number) {
  const date = new Date(time)
  const midnight = new Date().setHours(0, 0, 0, 0)
  const hour = date.toLocaleTimeString('pl', { hour: '2-digit', minute: '2-digit' })
  if (time >= midnight) return `Dzisiaj ${hour}`
  if (time >= midnight - 24 * HOUR) return `Wczoraj ${hour}`
  return `${date.toLocaleDateString('pl', { day: 'numeric', month: 'long' })}, ${hour}`
}

type Delivery = Message['delivery'] | 'pending'
const receipts = {
  pending: { icon: Clock3, text: 'Wysyłanie' },
  received: { icon: CheckCheck, text: 'Odebrano' },
  failed: { icon: CircleAlert, text: 'Nie potwierdzono odbioru' },
  cancelled: { icon: Square, text: 'Wysyłanie zatrzymane' },
}

function Receipt({ status }: { status: NonNullable<Delivery> }) {
  const { icon: Icon, text } = receipts[status]
  return (
    <span className="receipt" data-delivery={status} role="img" aria-label={text} title={text}>
      <Icon size={15} strokeWidth={2.25} />
    </span>
  )
}

// Bardzo szybka odpowiedź może przyjść w tej samej klatce co potwierdzenie.
// Krótka sekwencja dotyczy tylko prezentacji. Nigdy nie wstrzymuje żądania ani zapisu.
function useHandoff(receivedId: string | undefined, still: boolean) {
  const seen = useRef(receivedId)
  const [beat, setBeat] = useState<'nod' | 'dots' | null>(null)
  useLayoutEffect(() => {
    const fresh = receivedId && receivedId !== seen.current
    seen.current = receivedId
    if (!fresh || still) {
      setBeat(null)
      return
    }
    setBeat('nod')
    const dots = setTimeout(() => setBeat('dots'), 410)
    const settle = setTimeout(() => setBeat(null), 910)
    return () => {
      clearTimeout(dots)
      clearTimeout(settle)
    }
  }, [receivedId, still])
  return beat
}

type ThreadProps = {
  chat: Chat
  turn?: Turn
  drafting: boolean
  input: RefObject<HTMLTextAreaElement | null>
  onRetry(): void
}

export function Thread({ chat, turn, drafting, input, onRetry }: ThreadProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const column = useRef<HTMLDivElement>(null)
  const target = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const still = useReducedMotion()
  const agent = chat.agent ?? 'meldbot'
  const { name, color } = useAgent(agent)
  const last = chat.messages.at(-1)
  const all = turn ? [...chat.messages, ...turn.tail] : chat.messages
  const deliveryOf = (message: Message): Delivery => {
    if (turn && message === last) return turn.accepted ? 'received' : 'pending'
    return message.delivery ?? (turn?.tail.includes(message) ? 'pending' : undefined)
  }
  // Ostatnie, co agent już przeczytał: pytanie albo dopisek.
  const heard = all.findLastIndex((message) => message.role === 'user' && deliveryOf(message) === 'received')
  const acknowledged = turn ? turn.accepted : last?.role === 'assistant' && !last.error
  const beat = useHandoff(acknowledged ? all[heard]?.id : undefined, still)
  const working = Boolean(turn?.accepted || beat)
  const rows = beat === 'nod' ? all.filter((message, index) => index <= heard || message.role === 'user') : all
  const tail = rows.at(-1)
  const delivery = tail?.role === 'user' ? deliveryOf(tail) : undefined
  const aim = turn && !turn.accepted ? 'prompt' : drafting ? 'input' : tail?.role === 'user' ? 'prompt' : 'answer'

  // Gdy rośnie dymek, zachowaj dół w polu widzenia, chyba że czytelnik przewinął historię.
  useLayoutEffect(() => {
    const panel = scroller.current!
    const follow = () => {
      if (pinned.current) panel.scrollTop = panel.scrollHeight
    }
    const observer = new ResizeObserver(follow)
    observer.observe(column.current!)
    observer.observe(panel)
    follow()
    return () => observer.disconnect()
  }, [])

  const previous = useRef<{ id: string; height: number } | null>(null)
  useLayoutEffect(() => {
    const bubble = target.current
    const row = bubble?.parentElement
    const panel = scroller.current!
    if (!bubble || !row || !tail) return
    const before = previous.current
    const added = before?.id !== tail.id
    const height = bubble.offsetHeight
    previous.current = { id: tail.id, height }
    if (added && tail.role === 'user') pinned.current = true
    if (!still && (turn || beat || !added)) {
      if (added) {
        row.animate([
          { marginTop: '-16px', height: '0px', transform: 'scale(.9)', clipPath: 'inset(0)' },
          { marginTop: getComputedStyle(row).marginTop, height: height + 'px', transform: 'scale(1)', clipPath: 'inset(0)' },
        ], { duration: 255, easing: 'cubic-bezier(.36,.05,.22,1)' })
      } else if (tail.role === 'assistant' && before.height !== height) {
        const [growing] = row.getAnimations()
        const from = growing ? row.offsetHeight : before.height
        growing?.cancel()
        row.animate({ height: [from + 'px', height + 'px'], clipPath: ['inset(0)', 'inset(0)'] },
          { duration: 180, easing: 'ease-out' })
      }
    }
    if (pinned.current) panel.scrollTop = panel.scrollHeight
  }, [tail, turn, beat, still])

  return (
    <div
      className="thread"
      ref={scroller}
      onClickCapture={({ target }) => {
        // Rozwinięty wynik czyta się od góry, więc nie przewijamy na koniec.
        if ((target as Element).closest('summary')) pinned.current = false
      }}
      onScroll={({ currentTarget: el }) => {
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
      }}
    >
      <div className="column messages" ref={column} style={{ '--agent': color } as CSSProperties}>
        {rows.map((message, index) => {
          const before = rows[index - 1]?.at ?? 0
          const isLast = message === tail
          return (
            <Fragment key={message.id}>
              {message.at && message.at - before > HOUR && <time className="stamp">{stamp(message.at)}</time>}
              <div className={`row ${message.role}${isLast ? ' is-last' : ''}`} data-step={message.step}>
                <Bubble message={message} target={isLast ? target : undefined}
                  pending={message.role === 'user' && deliveryOf(message) === 'pending'} />
                {!isLast && message.role === 'assistant' && message.text && !message.step && (
                  <div className="actions"><CopyButton text={message.text} /></div>
                )}
              </div>
            </Fragment>
          )
        })}
        <div className="reply-seat">
          <Companion
            agent={agent}
            aim={aim}
            input={input}
            target={target}
            working={working}
            success={last?.role === 'assistant' && !last.error}
          />
          <span className="sr-only" role="status">
            {turn ? turn.accepted ? `${name} odpowiada` : 'Wysyłanie' : ''}
          </span>
          {delivery && <Receipt status={delivery} />}
          {!turn && tail && tail === last && (
            <div className="actions">
              {tail.role === 'assistant' && tail.text && <CopyButton text={tail.text} />}
              <button className="icon" aria-label="Ponów odpowiedź" title="Ponów odpowiedź" onClick={onRetry}>
                <RotateCw size={15} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

type BubbleProps = { message: Message; pending: boolean; target?: RefObject<HTMLDivElement | null> }

const Bubble = memo(function Bubble({ message, pending, target }: BubbleProps) {
  if (message.role === 'user') {
    return (
      <div className="from-user" ref={target} data-pending={pending}>
        {message.files && <Files files={message.files} />}
        {message.text && <p>{message.text}</p>}
      </div>
    )
  }
  return (
    <div className="from-bot" ref={target}>
      {message.team && <Crew team={message.team} />}
      {message.text && <Prose text={message.text} />}
      {message.error && (
        <p className="error" role="alert">
          {message.error}
        </p>
      )}
    </div>
  )
})

function Prose({ text }: { text: string }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={{
        a: ({ node: _, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
        // Obrazy z sieci mogłyby zdradzić treść rozmowy obcym serwerom, więc pokazujemy sam link.
        img: ({ src, alt }) => (
          <a href={typeof src === 'string' ? src : undefined} target="_blank" rel="noreferrer">
            {alt || 'Obraz'}
          </a>
        ),
        table: ({ node: _, ...props }) => (
          <div className="table">
            <table {...props} />
          </div>
        ),
      }}
    >
      {text}
    </Markdown>
  )
}

const states = { working: 'pracuje', done: 'gotowe', failed: 'nie udało się' }

/** Kto i co robi dla szefa; wynik każdej osoby da się rozwinąć. */
function Crew({ team }: { team: Member[] }) {
  const agents = useAgents()
  return (
    <ul className="crew" aria-label="Zespół">
      {team.map(({ agent, task, state, notes = [], text }) => (
        <li key={agent} data-state={state}>
          <details>
            <summary>
              <Avatar agent={agent} size={26} busy={state === 'working'} />
              <strong>{agentOf(agents, agent).name}</strong>
              <small>{(state === 'working' && notes.at(-1)) || states[state]}</small>
              <ChevronRight size={15} />
            </summary>
            <div className="crew-work">
              <p>{task}</p>
              {notes.length > 0 && (
                <ul className="crew-notes">
                  {notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              )}
              {text && <Prose text={text} />}
            </div>
          </details>
        </li>
      ))}
    </ul>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  const label = copied ? 'Skopiowano' : 'Kopiuj'
  return (
    <button
      className="icon"
      aria-label={label}
      title={label}
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </button>
  )
}
