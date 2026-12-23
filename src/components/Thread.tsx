import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { bezier, motion } from '../design/tokens'
import { fromServer, locale, t, useLanguage } from '../i18n'
import type { Chat, Member, Message, Turn } from '../types'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { type Delivery, receiptText, useReplyView } from '../lib/useReplyView'
import { Files } from './Files'
import { agentOf, useAgent, useAgents } from '../lib/agents'
import { Avatar, useReducedMotion } from './Agents'
import { Companion } from './Companion'

const HOUR = 3600e3

function stamp(time: number) {
  const date = new Date(time)
  const midnight = new Date().setHours(0, 0, 0, 0)
  const hour = date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
  if (time >= midnight) return t('Today {hour}', { hour })
  if (time >= midnight - 24 * HOUR) return t('Yesterday {hour}', { hour })
  return `${date.toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}, ${hour}`
}

const receipts = { pending: 'clock', received: 'received', failed: 'warning', cancelled: 'cancelled' } as const

function Receipt({ status }: { status: Delivery }) {
  const text = t(receiptText[status])
  return (
    <span className="receipt" data-delivery={status} role="img" aria-label={text} title={text}>
      <Icon name={receipts[status]} size={15} bold />
    </span>
  )
}

type ThreadProps = {
  chat: Chat
  turn?: Turn
  onRetry(): void
}

export function Thread({ chat, turn, onRetry }: ThreadProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const column = useRef<HTMLDivElement>(null)
  const target = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const [away, setAway] = useState(false)

  function jumpToLatest() {
    const panel = scroller.current!
    pinned.current = true
    setAway(false)
    panel.scrollTop = panel.scrollHeight
  }
  const still = useReducedMotion()
  const agent = chat.agent ?? 'meldbot'
  const { name, color } = useAgent(agent)
  const { rows, tail, delivery, deliveryOf, canRetry, beat, working } = useReplyView(chat, turn, still)

  // When a bubble grows, keep the bottom in view unless the reader has scrolled back in the history.
  useLayoutEffect(() => {
    const panel = scroller.current!
    const follow = () => {
      if (pinned.current) panel.scrollTop = panel.scrollHeight
      setAway(panel.scrollHeight - panel.scrollTop - panel.clientHeight >= 40)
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
        ], { duration: motion.open.duration, easing: bezier(motion.open.curve) })
      } else if (tail.role === 'assistant' && before.height !== height) {
        const [growing] = row.getAnimations()
        const from = growing ? row.offsetHeight : before.height
        growing?.cancel()
        row.animate({ height: [from + 'px', height + 'px'], clipPath: ['inset(0)', 'inset(0)'] },
          { duration: motion.grow.duration, easing: 'ease-out' })
      }
    }
    if (pinned.current) panel.scrollTop = panel.scrollHeight
  }, [tail, turn, beat, still])

  return (
    <>
      <div
        className="thread"
        ref={scroller}
        onClickCapture={({ target }) => {
          // An expanded result is read from the top, so we do not scroll to the end.
          if ((target as Element).closest('summary')) pinned.current = false
        }}
        onScroll={({ currentTarget: el }) => {
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          setAway(!pinned.current)
        }}
      >
        <div className="column messages" ref={column} style={{ '--agent': color } as CSSProperties}>
          {rows.map((message, index) => {
            const before = rows[index - 1]?.at ?? 0
            const isLast = message === tail
            return (
              <Fragment key={message.id}>
                {message.at && message.at - before > HOUR && <time className="stamp">{stamp(message.at)}</time>}
                <div className={`row ${message.role}${isLast ? ' is-last' : ''}`} data-step={message.step || !!message.team}>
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
            <Companion agent={agent} working={working} />
            <span className="sr-only" role="status">
              {turn ? turn.accepted ? t('{name} is replying', { name }) : t('Sending') : ''}
            </span>
            {delivery && <Receipt status={delivery} />}
            {canRetry && tail && (
              <div className="actions">
                {tail.role === 'assistant' && tail.text && <CopyButton text={tail.text} />}
                <Round icon="retry" label={t('Retry the reply')} onPress={onRetry} />
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="thread-end">
        {away && (
          <Round kind="floating" size="medium" icon="down" label={t('Scroll to the latest message')} onPress={jumpToLatest} />
        )}
      </div>
    </>
  )
}

type BubbleProps = { message: Message; pending: boolean; target?: RefObject<HTMLDivElement | null> }

const Bubble = memo(function Bubble({ message, pending, target }: BubbleProps) {
  useLanguage()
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
          {fromServer(message.error)}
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
        // Images from the web could reveal the chat to strangers' servers, so we only show the link.
        img: ({ src, alt }) => (
          <a href={typeof src === 'string' ? src : undefined} target="_blank" rel="noreferrer">
            {alt || t('Image')}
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

const states = { working: 'working', done: 'done', failed: 'failed' } as const

/** Who does what for the lead; each person's result can be expanded. */
function Crew({ team }: { team: Member[] }) {
  const agents = useAgents()
  return (
    <ul className="crew" aria-label={t('Team')}>
      {team.map(({ agent, task, state, notes = [], text }) => (
        <li key={agent} data-state={state}>
          <details>
            <summary>
              <Avatar agent={agent} size={26} busy={state === 'working'} />
              <strong>{agentOf(agents, agent).name}</strong>
              <small>{(state === 'working' && notes.at(-1)) || t(states[state])}</small>
              <Icon name="chevronRight" size={15} />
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
              {text && <Prose text={state === 'failed' ? fromServer(text) : text} />}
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
  return (
    <Round
      icon={copied ? 'check' : 'copy'}
      label={copied ? t('Copied') : t('Copy')}
      onPress={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
    />
  )
}
