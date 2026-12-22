import { Check, Copy, RotateCw } from 'lucide-react'
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Chat, Message } from '../types'
import { Files } from './Files'
import { Ball, chatColor } from './Balls'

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
        {chat.messages.map((message, index) => {
          // Godzina pojawia się na początku i po dłuższej przerwie.
          const before = chat.messages[index - 1]?.at ?? 0
          const isLast = message === last
          return (
            <Fragment key={message.id}>
              {message.at && message.at - before > HOUR && <time className="stamp">{stamp(message.at)}</time>}
              <div className={`row ${message.role}${isLast ? ' is-last' : ''}`}>
                <Bubble message={message} color={chatColor(chat.id)} writing={isLast && busy} />
                {!(isLast && busy) && (message.role === 'assistant' || isLast) && (
                  <div className="actions">
                    {message.role === 'assistant' && message.text && <CopyButton text={message.text} />}
                    {isLast && retry}
                  </div>
                )}
              </div>
            </Fragment>
          )
        })}
        {waiting && (
          <div className="row assistant is-last">
            <div className="from-bot">
              <Ball size={26} color={chatColor(chat.id)} busy />
              <Status text="Myśli…" />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const Bubble = memo(function Bubble({ message, color, writing }: { message: Message; color: string; writing: boolean }) {
  if (message.role === 'user') {
    return (
      <div className="from-user">
        {message.files && <Files files={message.files} />}
        {message.text && <p>{message.text}</p>}
      </div>
    )
  }
  return (
    <div className="from-bot">
      <Ball size={26} color={color} />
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
        {message.text}
      </Markdown>
      {writing && message.role === 'assistant' && <Status text="Pisze…" />}
      {message.error && (
        <p className="error" role="alert">
          {message.error}
        </p>
      )}
    </div>
  )
})

function Status({ text }: { text: string }) {
  return (
    <p className="status" role="status">
      <i className="spinner" aria-hidden="true" />
      {text}
    </p>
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
