import { Check, Copy, RotateCw } from 'lucide-react'
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Chat, Message } from '../types'
import { Files } from './Files'
import { agents, Avatar, type AgentId } from './Agents'

/** Awatar przy odpowiedzi, wystaje z lewego dolnego rogu dymka. */
const FACE = 40
const HOUR = 3600e3

function stamp(time: number) {
  const date = new Date(time)
  const midnight = new Date().setHours(0, 0, 0, 0)
  const hour = date.toLocaleTimeString('pl', { hour: '2-digit', minute: '2-digit' })
  if (time >= midnight) return `Dzisiaj ${hour}`
  if (time >= midnight - 24 * HOUR) return `Wczoraj ${hour}`
  return `${date.toLocaleDateString('pl', { day: 'numeric', month: 'long' })}, ${hour}`
}

export function Thread({ chat, busy, onRetry }: { chat: Chat; busy: boolean; onRetry(): void }) {
  const scroller = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const last = chat.messages.at(-1)
  const waiting = busy && last?.role === 'user'
  // Kropki i gotowa odpowiedź zajmują ten sam wiersz, bez ponownego montowania awatara.
  const rows = waiting ? [...chat.messages, undefined] : chat.messages

  // Trzymamy się dołu, dopóki użytkownik sam nie przewinie w górę.
  useLayoutEffect(() => {
    if (last?.role === 'user') pinned.current = true
    if (pinned.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [last])

  const retry = (
    <button className="icon" aria-label="Ponów odpowiedź" title="Ponów odpowiedź" onClick={onRetry}>
      <RotateCw size={15} />
    </button>
  )

  return (
    <div
      className="thread"
      ref={scroller}
      onScroll={({ currentTarget: el }) => {
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
      }}
    >
      <div className="column messages">
        {rows.map((message, index) => {
          // Godzina pojawia się na początku i po dłuższej przerwie.
          const before = chat.messages[index - 1]?.at ?? 0
          const isLast = index === rows.length - 1
          const role = message?.role ?? 'assistant'
          const key = role === 'assistant' ? 'reply-' + chat.messages[index - 1]?.id : message?.id
          return (
            <Fragment key={key}>
              {message?.at && message.at - before > HOUR && <time className="stamp">{stamp(message.at)}</time>}
              <div className={`row ${role}${isLast ? ' is-last' : ''}`}>
                <Bubble message={message} agent={chat.agent} />
                {message && !(isLast && busy) && (message.role === 'assistant' || isLast) && (
                  <div className="actions">
                    {message.role === 'assistant' && message.text && <CopyButton text={message.text} />}
                    {isLast && retry}
                  </div>
                )}
              </div>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

const Bubble = memo(function Bubble({ message, agent }: { message: Message | undefined; agent?: AgentId }) {
  if (message?.role === 'user') {
    return (
      <div className="from-user">
        {message.files && <Files files={message.files} />}
        {message.text && <p>{message.text}</p>}
      </div>
    )
  }
  return (
    <div className={message ? 'from-bot' : 'from-bot pending'}>
      <div className="reply-face" role={message ? undefined : 'status'}
        aria-label={message ? undefined : `${agents[agent ?? 'meldbot'].name} odpowiada`}>
        <svg className="reply-drops" width="64" height="40" viewBox="0 0 64 40" aria-hidden="true">
          <g fill={agents[agent ?? 'meldbot'].color} filter="url(#meld)">
            <circle cx="32" cy="20" r="5.6" />
            <circle cx="32" cy="20" r="5.6" />
            <circle cx="32" cy="20" r="5.6" />
          </g>
        </svg>
        <Avatar size={FACE} agent={agent} />
      </div>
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
        {message?.text ?? ''}
      </Markdown>
      {message?.error && (
        <p className="error" role="alert">
          {message.error}
        </p>
      )}
    </div>
  )
})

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
