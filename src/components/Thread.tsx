import { createContext, Fragment, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { Browser } from './Browser'
import { useChatBrowser } from '../lib/useBrowser'
import Markdown, { type ExtraProps } from 'react-markdown'
import { replyParts } from '../lib/replyParts'
import remarkGfm from 'remark-gfm'
import { isOpen } from '../../core/choice.js'
import { EDITOR } from '../../core/flow.js'
import { bezier, motion } from '../design/tokens'
import { t, useLanguage } from '../i18n'
import { passedFrom } from '../lib/threads'
import type { Chat, ChoiceAnswer, Member, Message, Turn } from '../types'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { useThreadWindow } from '../lib/useRecent'
import { type Delivery, receiptText, useReplyView } from '../lib/useReplyView'
import { Button } from '../ui/Button'
import { Empty } from '../ui/Empty'
import { Press } from '../ui/Press'
import { Field } from '../ui/Field'
import { Choice } from './Choice'
import { Deeds } from './Deeds'
import { Files } from './Files'
import { statusOf } from '../lib/activity'
import { isNotice, noticeIcon, noticeTask, noticeText } from '../lib/background'
import { taskId } from '../lib/chatTasks'
import { dayName, hourOf, momentOf, openedDay } from '../lib/sent'
import { useMinute } from '../lib/useMinute'
import { agentOf, useAgent, useAgents } from '../lib/agents'
import { AdapterIcon } from './AdapterIcon'
import { useStopReading } from '../lib/speech'
import { ReadButton } from './ReadButton'
import { Avatar, useReducedMotion } from './Agents'
import { Companion } from './Companion'
import { captionOf } from '../lib/pictures'
import type { Goal } from '../lib/pending'
import { ThreadIcon } from './ThreadIcon'
import { Pictures } from './Pictures'
import { Picker, type Picking, Pills, useHold } from './Reactions'
import { Trouble } from './Technical'
import { Feelings } from '../lib/feelings'
import { markMentions, mayMention, TaskReferences } from '../lib/taskReferences'
import { TaskMention } from './TaskMention'

const Day = ({ at }: { at: number }) => <time className="stamp" dateTime={new Date(at).toISOString()}>{dayName(at, useMinute())}</time>
const Sent = ({ at }: { at?: number }) => at && <time className="sent" dateTime={new Date(at).toISOString()} title={momentOf(at)}>{hourOf(at)}</time>

const receipts = { pending: 'clock', received: 'received', failed: 'warning', cancelled: 'cancelled' } as const

function Receipt({ status }: { status: Delivery }) {
  const text = t(receiptText[status])
  return (
    <span className="receipt" data-delivery={status} role="img" aria-label={text} title={text}>
      <Icon name={receipts[status]} size={15} bold />
    </span>
  )
}

export const ShowTechnical = createContext(false)

type ThreadProps = {
  chat: Chat
  showBrowser?: boolean
  turn?: Turn
  line?: string
  blocked?: { id: string; waiting: Set<string>; retry(): void; discard(): void }
  onRetry(): void
  /** Loads a picture that waits for the user. */
  onPicture(message: Message, index: number): Promise<unknown>
  /** Missing when the server cannot change what was sent. */
  changes?: {
    /** Asks a question again with a new text. */
    edit(message: Message, text: string): void
    /** A copy of the chat up to this reply. */
    branch(message: Message): void
    /** Whether an edited question goes on in a copy. */
    continuesInCopy(message: Message): boolean
  }
  /** Opens a clean side thread that takes only this passage along. */
  onThread?(message: Message): void
  /** Opens the thread an outcome came from. Missing when it no longer exists. */
  threadOf?(from: { thread?: string; kind?: string; detail?: string }): { chat: Chat; open(): void } | undefined
  /** What stands at the very top instead of the greeting. */
  head?: ReactNode
  /** A message found in the search: it is shown first. */
  goal?: Goal
  only?: ReadonlySet<string>
  /** Puts the user's reaction on a message or takes it back. Missing when the server has no reactions. */
  react?(message: Message, emoji: string): void
  onChoose(message: Message, answer: ChoiceAnswer, reply: string): Promise<unknown>
}

export function Thread({ blocked, chat, showBrowser, turn, line, onRetry, onPicture, changes, onThread, threadOf, head, goal, only, react, onChoose: onAnswer }: ThreadProps) {
  const browser = useChatBrowser(turn?.actions)

  const [editing, setEditing] = useState<string | null>(null)
  const [picking, setPicking] = useState<Picking | null>(null)
  // Bubbles get a function that never changes, so they are not redrawn with every change in a reply.
  const reacting = useRef(react)
  const choosing = useRef(onAnswer)
  useEffect(() => {
    reacting.current = react
    choosing.current = onAnswer
  })
  useStopReading(chat.messages)
  const toggle = useCallback((message: Message, emoji: string) => reacting.current?.(message, emoji), [])
  const hold = useCallback((message: Message, from: HTMLElement) => setPicking({ id: message.id, from, touch: true }), [])
  const scroller = useRef<HTMLDivElement>(null)
  const column = useRef<HTMLDivElement>(null)
  const target = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  /** What stays at the top of the view: the line above new messages, or a reply longer than the view. */
  const held = useRef<HTMLElement | null>(null)
  const divider = useRef<HTMLDivElement>(null)
  const onChoose = useCallback<ThreadProps['onChoose']>((...answer) => {
    pinned.current = true
    held.current = null
    return choosing.current(...answer)
  }, [])
  const seen = useRef(0)
  const opened = useRef(false)
  const gliding = useRef(false)
  const jumpingUntil = useRef(0)
  const interruptJump = () => {
    jumpingUntil.current = 0
  }
  const [away, setAway] = useState(false)
  const [touchingJump, setTouchingJump] = useState(false)

  function toEnd(panel: HTMLElement) {
    const start = held.current?.isConnected && held.current
    const top = start
      ? Math.min(panel.scrollHeight, start.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop - parseFloat(getComputedStyle(column.current!).paddingTop))
      : panel.scrollHeight
    panel.scrollTo({ top, behavior: 'instant' })
    seen.current = panel.scrollTop
  }

  function jumpToLatest() {
    const panel = scroller.current!
    pinned.current = true
    held.current = null
    anchor.current = null
    gliding.current = false
    jumpingUntil.current = performance.now() + motion.arrive.duration
    showLatest()
    setAway(false)
    toEnd(panel)
  }

  function stopMomentum() {
    const panel = scroller.current!
    panel.style.overflowY = 'hidden'
    requestAnimationFrame(() => requestAnimationFrame(() => {
      panel.style.overflowY = ''
      if (pinned.current) toEnd(panel)
    }))
  }

  const anchor = useRef<{ row: HTMLElement; top: number } | null>(null)
  function loadPage(older: boolean) {
    pinned.current = false
    held.current = null
    const children = column.current!.children
    const row = children[older ? 1 : children.length - 2] as HTMLElement
    anchor.current = { row, top: row.offsetTop }
    if (older) showOlder()
    else showNewer()
  }
  const still = useReducedMotion()
  const agent = chat.agent ?? 'meldbot'
  const { name, color, greeting } = useAgent(agent)
  const technical = useContext(ShowTechnical)
  const { rows: all, tail, fresh, delivery, deliveryOf, canRetry, beat, working } = useReplyView(chat, turn, still, technical, line)
  const rows = only ? all.filter(({ id }) => only.has(id)) : all
  const { start, end, showOlder, showNewer, showLatest } = useThreadWindow(rows, goal, fresh)
  const more = end < rows.length
  const endsInChat = !only || Boolean(tail && only.has(tail.id))

  const { references, open: openTask } = useContext(TaskReferences)
  const agents = useAgents()
  const doing = turn && statusOf(turn, agent, (id) => agentOf(agents, id).name)
  /** A finished bubble that the server already has. */
  const reactable = (message: Message) =>
    Boolean(react && !blocked?.waiting.has(message.id) && !message.choice && (message.text || message.files) && !turn?.tail.includes(message)) && !['pending', 'failed'].includes(deliveryOf(message) ?? '')
  const picked = picking && rows.find(({ id }) => id === picking.id)
  const reactButton = (message: Message) => (
    <Round
      className="react"
      icon="react"
      label={t('React')}
      aria-expanded={picking?.id === message.id}
      // Otherwise this press would first close the row as a click outside it, and then open it again.
      onPointerDown={(event) => event.stopPropagation()}
      onPress={({ currentTarget }) => setPicking(picking?.id === message.id ? null : { id: message.id, from: currentTarget, touch: false })}
    />
  )

  useLayoutEffect(() => {
    const before = anchor.current
    anchor.current = null
    if (!before?.row.isConnected) {
      if (pinned.current && !more) toEnd(scroller.current!)
      return
    }
    const panel = scroller.current!
    panel.scrollTop += before.row.offsetTop - before.top
    seen.current = panel.scrollTop
  }, [start, end])

  // When a bubble grows, keep the bottom in view unless the reader has scrolled back in the history.
  useLayoutEffect(() => {
    const panel = scroller.current!
    const follow = () => {
      if (pinned.current) toEnd(panel)
      setAway(panel.scrollHeight - panel.scrollTop - panel.clientHeight >= 40)
    }
    const observer = new ResizeObserver(follow)
    // With its padding, which leaves room for what floats over the end of the chat.
    observer.observe(column.current!, { box: 'border-box' })
    observer.observe(panel)
    follow()
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const row = goal && document.getElementById(`message-${goal.id}`)
    if (!row) return
    pinned.current = false
    held.current = null
    gliding.current = opened.current && !still
    row.scrollIntoView({ block: 'center', behavior: gliding.current ? 'smooth' : 'auto' })
    seen.current = scroller.current!.scrollTop
    row.querySelector<HTMLElement>('.choice-card')?.focus({ preventScroll: true })
    row.setAttribute('data-found', 'true')
    const done = () => {
      gliding.current = false
      row.removeAttribute('data-found')
    }
    const timer = setTimeout(done, 2400)
    return () => {
      clearTimeout(timer)
      done()
    }
  }, [goal])

  const previous = useRef<{ id: string; height: number } | null>(null)
  const known = useRef<Set<string>>(undefined)
  const going = useRef(false)
  useLayoutEffect(() => {
    const bubble = target.current
    const row = bubble?.parentElement
    const panel = scroller.current!
    const old = known.current
    known.current = new Set(rows.map(({ id }) => id))
    // The last message comes together with the end of the reply.
    const live = Boolean(turn || beat || going.current)
    going.current = Boolean(turn)
    // Also above a follow-up that still waits.
    const arrived = old && live ? rows.filter(({ id, role }) => role === 'assistant' && !old.has(id)) : []
    const places = arrived.flatMap((message) => (message === tail ? row : document.getElementById(`message-${message.id}`)) ?? [])
    if (more && old && tail?.role === 'user' && !old.has(tail.id) && !isNotice(tail) && endsInChat) jumpToLatest()
    if (!bubble || !row || !tail) return
    const before = previous.current
    const added = before?.id !== tail.id
    const height = bubble.offsetHeight
    previous.current = { id: tail.id, height }
    if (added && tail.role === 'user') {
      pinned.current = true
      held.current = null
    }
    const reading = held.current
    // A reply is read from its start, so one longer than the view stops there. The next one does not take it away.
    if (places.length > 0 && pinned.current && (!reading?.isConnected || (reading !== divider.current && reading.firstElementChild!.clientHeight < panel.clientHeight))) held.current = places[0]
    if (!still) {
      for (const place of places) {
        const timing = { duration: motion.arrive.duration, easing: bezier(motion.ease) }
        place.animate([
          { marginTop: '0px', height: '0px', clipPath: 'inset(0)', overflow: 'clip' },
          { marginTop: getComputedStyle(place).marginTop, height: place.offsetHeight + 'px', clipPath: 'inset(0)', overflow: 'clip' },
        ], timing)
        place.firstElementChild!.animate([{ opacity: 0, transform: `translateY(${motion.arrive.rise}px)` }, { opacity: 1, transform: 'none' }], timing)
      }
      if (added && tail.role === 'user' && live) {
        row.animate([
          { marginTop: '-16px', height: '0px', transform: 'scale(.9)', clipPath: 'inset(0)', overflow: 'clip' },
          { marginTop: getComputedStyle(row).marginTop, height: height + 'px', transform: 'scale(1)', clipPath: 'inset(0)', overflow: 'clip' },
        ], { duration: motion.open.duration, easing: bezier(motion.open.curve) })
      } else if (!added && tail.role === 'assistant' && before.height !== height) {
        const [growing] = row.getAnimations()
        const from = growing ? row.offsetHeight : before.height
        growing?.cancel()
        row.animate({ height: [from + 'px', height + 'px'], clipPath: ['inset(0)', 'inset(0)'], overflow: ['clip', 'clip'] },
          { duration: motion.grow.duration, easing: 'ease-out' })
      }
    }
    if (pinned.current) toEnd(panel)
  }, [tail, turn, beat, still])

  useLayoutEffect(() => {
    const opening = !opened.current
    opened.current = true
    if (!fresh) return
    const panel = scroller.current!
    const hold = () => {
      if (document.visibilityState !== 'visible' || !pinned.current) return
      held.current = divider.current
      toEnd(panel)
      setAway(panel.scrollHeight - panel.scrollTop - panel.clientHeight >= 40)
    }
    if (document.visibilityState !== 'visible') document.addEventListener('visibilitychange', hold, { once: true })
    else if (opening || document.hasFocus()) hold()
    return () => {
      document.removeEventListener('visibilitychange', hold)
      held.current = null
    }
  }, [fresh])

  return (
    <Feelings value={turn?.feelings}>
      <div
        className="thread"
        ref={scroller}
        onPointerDownCapture={interruptJump}
        onWheelCapture={interruptJump}
        onKeyDownCapture={interruptJump}
        onClickCapture={({ target }) => {
          // An expanded result is read from the top, so we do not scroll to the end.
          if ((target as Element).closest('summary, .deeds-more')) {
            pinned.current = false
            held.current = null
          }
        }}
        onScroll={({ currentTarget: el }) => {
          if (pinned.current && !held.current && !more && performance.now() < jumpingUntil.current) {
            if (el.scrollHeight - el.clientHeight - el.scrollTop > 1) {
              jumpingUntil.current = performance.now() + motion.arrive.duration
              toEnd(el)
            }
            return
          }
          const up = el.scrollTop < seen.current
          const far = more || el.scrollHeight - el.scrollTop - el.clientHeight >= 40
          if (held.current && Math.abs(el.scrollTop - seen.current) >= 1) {
            held.current = null
            pinned.current = !far
          }
          // Only moving up is leaving the end. The chat growing or its window shrinking is not.
          if (!far) pinned.current = true
          else if (el.scrollTop < seen.current) pinned.current = false
          seen.current = el.scrollTop
          setAway(!pinned.current || (Boolean(held.current) && far))
          if (up && !gliding.current && start > 0 && el.scrollTop < el.clientHeight) loadPage(true)
        }}
      >
        <div className="column messages" ref={column} style={{ '--agent': color } as CSSProperties}>
          {/* The greeting is not a part of what the model reads. */}
          {start === 0 ? !only && (head ?? (
            <div className="row assistant"><div className="from-bot"><p>{greeting}</p></div></div>
          )) : (
            <Button
              className="older"
              kind="quiet"
              size="tiny"
              label={t('Show older messages')}
              onPress={() => loadPage(true)}
            />
          )}
          {only && rows.length === 0 && <Empty icon="tasks" text={t('This chat has no messages about this task.')} />}
          {rows.slice(start, end).map((message, index) => {
            const isLast = message === tail
            const { deeds } = message
            const mine = message.role === 'user'
            const day = openedDay(rows, start + index)
            const separator = (
              <>
                {message.id === fresh && <NewLine ref={divider} />}
                {day !== undefined && <Day at={day} />}
              </>
            )
            if (isNotice(message)) {
              const task = noticeTask(message, references)
              const thread = threadOf?.(message)
              return (
                <Fragment key={message.id}>
                  {separator}
                  <p id={`message-${message.id}`} className="notice">
                    {task?.kind && <AdapterIcon kind={task.kind} label={task.program} />}
                    {thread ? <ThreadIcon look={thread.chat} size={20} /> : <Icon name={noticeIcon(message)} size={14} />}
                    {thread ? <Press onPress={thread.open}>{noticeText(message)}</Press> : task && openTask && !only
                      ? <Press onPress={() => openTask(taskId(task.number), message.id)}>{noticeText(message)}</Press>
                      : <span>{noticeText(message)}</span>}
                  </p>
                </Fragment>
              )
            }
            if (deeds) {
              return (
                <Fragment key={message.id}>
                  {separator}
                  <div className={`row assistant${isLast ? ' is-last' : ''}`} data-step="true">
                    <Deeds deeds={deeds} talker={agent} technical={technical} threadOf={threadOf} target={isLast ? target : undefined} />
                  </div>
                </Fragment>
              )
            }
            if (mine && editing === message.id && changes) {
              return (
                <Fragment key={message.id}>
                  {separator}
                  <Rewrite
                    text={message.text}
                    copy={changes.continuesInCopy(message)}
                    onSave={(text) => {
                      setEditing(null)
                      if (text !== message.text) changes.edit(message, text)
                    }}
                    onClose={() => setEditing(null)}
                  />
                </Fragment>
              )
            }
            return (
              <Fragment key={message.id}>
                {separator}
                <div id={`message-${message.id}`} className={`row ${message.role}${isLast ? ' is-last' : ''}`} data-step={message.step || !!message.team}>
                  <Bubble message={message} from={mine && message.thread ? threadOf?.(message) : undefined} doing={message.team && turn?.doing} target={isLast ? target : undefined}
                    onPicture={onPicture} onChoose={onChoose} pending={message.role === 'user' && deliveryOf(message) === 'pending'}
                    onReact={reactable(message) ? toggle : undefined} onHold={reactable(message) ? hold : undefined} />
                  {!mine && !message.choice && (isLast || !message.text || message.step) && (
                    <div className="actions" data-lone>
                      {reactable(message) && reactButton(message)}
                      <Sent at={message.at} />
                    </div>
                  )}
                  {!isLast && !mine && message.text && !message.step && !message.choice && (
                    <div className="actions">
                      {reactable(message) && reactButton(message)}
                      <CopyButton text={message.text} />
                      <ReadButton id={message.id} text={message.text} />
                      {onThread && !turn?.tail.includes(message) && <Aside onPress={() => onThread(message)} />}
                      {changes && !turn?.tail.includes(message) && <Branch onPress={() => changes.branch(message)} />}
                      <Sent at={message.at} />
                    </div>
                  )}
                  {mine && message.text && (
                    <div className="actions">
                      <Sent at={message.at} />
                      {/* Until it arrives, the server has nothing to change. */}
                      {changes && !blocked?.waiting.has(message.id) && deliveryOf(message) !== 'pending' && deliveryOf(message) !== 'failed' && !turn?.tail.includes(message) && (
                        <Round icon="edit" label={t('Edit the message')} onPress={() => setEditing(message.id)} />
                      )}
                      <CopyButton text={message.text} />
                      {reactable(message) && reactButton(message)}
                    </div>
                  )}
                  {mine && !message.text && (
                    <div className="actions">
                      <Sent at={message.at} />
                      {reactable(message) && reactButton(message)}
                    </div>
                  )}
                </div>
                {mine && blocked?.id === message.id && (
                  <div className="send-paused">
                    <span role="alert">{t('Sending paused. Retry or discard this message to send later messages.')}</span>
                    <Button size="small" label={t('Retry sending')} onPress={blocked.retry} />
                    <Button size="small" kind="quiet" danger label={t('Discard message')} onPress={blocked.discard} />
                  </div>
                )}
              </Fragment>
            )
          })}
          {blocked && !rows.slice(start, end).some(({ id }) => id === blocked.id) && (
            <div role="alert">{t('Sending paused. Find the failed message in the full chat to retry or discard it.')}</div>
          )}
          {more && <Button className="older" kind="quiet" size="tiny" label={t('Show newer messages')} onPress={() => loadPage(false)} />}
          {!more && showBrowser && browser && <Browser key={browser.inline.agent} chat={chat.id} open {...browser} available />}
          {!more && <div className="reply-seat">
            {(working || agent !== EDITOR) && <Companion agent={agent} working={working} failed={Boolean(tail?.error || delivery === 'failed')} />}
            <span className="sr-only" role="status">
              {turn ? turn.accepted ? t('{name} is replying', { name }) : t('Sending') : isOpen(tail?.choice) ? t('{name} is waiting for your answer', { name }) : ''}
            </span>
            {working && doing && <small key={doing} className="doing" title={doing}>{doing}</small>}
            {endsInChat && !blocked && delivery && tail && !isNotice(tail) && <Receipt status={delivery} />}
            {endsInChat && !blocked && canRetry && tail && (
              <div className="actions">
                {tail.role === 'assistant' && tail.text && !tail.choice && <CopyButton text={tail.text} />}
                {tail.role === 'assistant' && tail.text && !tail.choice && <ReadButton id={tail.id} text={tail.text} />}
                <Round icon="retry" label={t('Retry the reply')} onPress={onRetry} />
                {onThread && tail.role === 'assistant' && tail.text && <Aside onPress={() => onThread(tail)} />}
                {changes && tail.role === 'assistant' && tail.text && <Branch onPress={() => changes.branch(tail)} />}
              </div>
            )}
          </div>}
        </div>
      </div>
      {picking && picked && reactable(picked) && (
        <Picker
          key={picking.id}
          {...picking}
          at={picked.at}
          mine={picked.role === 'user'}
          current={picked.reactions?.user}
          onPick={(emoji) => toggle(picked, emoji)}
          onClose={() => setPicking(null)}
        />
      )}
      <div className="thread-end">
        {(more || away || touchingJump) && (
          <Round
            kind="floating"
            size="medium"
            icon="down"
            label={t('Scroll to the latest message')}
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return
              event.preventDefault()
              if (event.pointerType === 'touch') {
                setTouchingJump(true)
                stopMomentum()
              }
              jumpToLatest()
            }}
            onTouchEnd={(event) => {
              event.preventDefault()
              setTouchingJump(false)
            }}
            onTouchCancel={() => setTouchingJump(false)}
            onPress={jumpToLatest}
          />
        )}
      </div>
    </Feelings>
  )
}

const NewLine = ({ ref }: { ref: RefObject<HTMLDivElement | null> }) => (
  <div className="new-line" ref={ref} role="separator" aria-label={t('New messages')}><span aria-hidden>{t('New')}</span></div>
)

const Aside = ({ onPress }: { onPress(): void }) => <Round icon="fromMain" label={t('Open a thread about this')} onPress={onPress} />
const Branch = ({ onPress }: { onPress(): void }) => <Round icon="branch" label={t('Continue in a copy from here')} onPress={onPress} />

/** A sent message being changed, in its own place. */
function Rewrite({ text, copy, onSave, onClose }: { text: string; copy: boolean; onSave(text: string): void; onClose(): void }) {
  const [draft, setDraft] = useState(text)
  const save = () => draft.trim() && onSave(draft.trim())
  return (
    <form
      className="rewrite"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Field
        bare
        multiline
        autoFocus
        rows={1}
        label={t('Edit the message')}
        value={draft}
        onFocus={({ currentTarget: field }) => field.setSelectionRange(field.value.length, field.value.length)}
        onChange={({ target }) => setDraft(target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          }
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || matchMedia('(pointer: coarse)').matches) return
          event.preventDefault()
          save()
        }}
      />
      <div className="rewrite-actions">
        <small>{copy ? t('Continues in a copy, and this chat stays as it is.') : t('The last reply will be replaced.')}</small>
        <Button kind="quiet" size="tiny" label={t('Cancel')} onPress={onClose} />
        <Button submit size="tiny" label={t('Send')} disabled={!draft.trim()} />
      </div>
    </form>
  )
}

type BubbleProps = {
  message: Message
  from?: { chat: Chat; open(): void }
  pending: boolean
  onPicture: ThreadProps['onPicture']
  onChoose: ThreadProps['onChoose']
  /** Only for a message with a team. */
  doing?: Turn['doing']
  target?: RefObject<HTMLDivElement | null>
  /** These two are missing when the message cannot get a reaction. */
  onReact?(message: Message, emoji: string): void
  onHold?(message: Message, element: HTMLElement): void
}

const Bubble = memo(function Bubble({ message, pending, onPicture, onChoose, doing, target, onReact, onHold, from }: BubbleProps) {
  useLanguage()
  const { name: asker } = useAgent(message.by)
  const [had] = useState(message.reactions)
  const held = useHold(onHold && ((element) => onHold(message, element)))
  const pills = message.reactions && (
    <Pills reactions={message.reactions} had={had} onRemove={onReact && ((emoji) => onReact(message, emoji))} />
  )
  if (message.role === 'user') {
    return (
      <div className="from-user" ref={target} data-pending={pending} {...held}>
        {message.thread ? <small><Icon name="fromMain" size={14} />{from ? <Press onPress={from.open}>{passedFrom(from.chat)}</Press> : passedFrom()}</small>
          : message.by && <small>{t('asked by {name}', { name: asker })}<Avatar agent={message.by} size={18} glance="off" /></small>}
        {message.files && <Files files={message.files} />}
        {message.text && <p>{message.text}</p>}
        {pills}
      </div>
    )
  }
  if (message.choice) return <Choice choice={message.choice} target={target} onChoose={(answer, reply) => onChoose(message, answer, reply)} />
  if (message.files) {
    const caption = captionOf(message.files, message.text)
    return (
      <div className="pictures-block" ref={target} {...held}>
        <Pictures files={message.files} caption={caption} onLoad={(index) => onPicture(message, index)}>
          {!caption && pills}
        </Pictures>
        {caption && (
          <div className="reply picture-caption">
            <Prose text={caption} bubbles />
            {pills}
          </div>
        )}
      </div>
    )
  }
  const failure = message.error && <Trouble problem={message.error} />
  if (failure && !message.text && !message.team) return <div className="failed" ref={target}>{failure}</div>
  const bubble = (
    <div className="reply" ref={failure ? undefined : target} {...held}>
      {message.team && <div className="from-bot"><Crew team={message.team} doing={doing} /></div>}
      {message.text && <Prose text={message.text} bubbles />}
      {pills}
    </div>
  )
  return failure ? <div className="failed" ref={target}>{bubble}{failure}</div> : bubble
})

const REMARK_PLUGINS = [remarkGfm]
const MARKDOWN_COMPONENTS: ComponentProps<typeof Markdown>['components'] = {
  mark: ({ node, children }) => <TaskMention number={Number(node?.properties.dataTask)}>{children}</TaskMention>,
  // An address that is not of the web, e.g. of a file on the agent's computer, arrives empty and leads nowhere.
  a: ({ node: _, href, ...props }) => (href ? <a href={href} {...props} target="_blank" rel="noreferrer" /> : <span>{props.children}</span>),
  // Images from the web could reveal the chat to strangers' servers, so we only show the link. Agents have a tool for showing them.
  img: ({ src, alt }) => (
    src ? <a href={typeof src === 'string' ? src : undefined} target="_blank" rel="noreferrer">{alt || t('Image')}</a> : <span>{alt || t('Image')}</span>
  ),
  pre: ({ node, children }) => {
    const code = node?.children[0]
    const inside = code?.type === 'element' ? code : undefined
    const language = String(inside?.properties.className ?? '').replace(/^language-/, '')
    return (
      <div className="code">
        <div className="code-head">
          <span>{language}</span>
          <CopyButton text={inside?.children.map((part) => (part.type === 'text' ? part.value : '')).join('').replace(/\n$/, '') ?? ''} />
        </div>
        <pre tabIndex={0}>{children}</pre>
      </div>
    )
  },
  table: ({ node: _, ...props }) => (
    <div className="table" tabIndex={0}>
      <table {...props} />
    </div>
  ),
}

type ProseProps = { text: string; bubbles?: boolean }
type MarkdownElement = NonNullable<ExtraProps['node']>

function splitReply() {
  return (tree: { children: MarkdownElement['children'] }) => {
    const parts = replyParts(tree.children, (node) => {
      if (node.type === 'text' && !node.value.trim()) return null
      if (node.type === 'element' && node.tagName === 'table') return 'table'
      if (node.type === 'element' && node.tagName === 'pre') return 'code'
      return 'prose'
    })
    tree.children = parts.map(({ kind, blocks }) => ({
      type: 'element', tagName: 'div', properties: { className: ['from-bot'], dataPart: kind }, children: blocks,
    }))
  }
}

const PlainProse = memo(function PlainProse({ text, bubbles }: ProseProps) {
  useLanguage()
  return (
    <Markdown remarkPlugins={REMARK_PLUGINS} rehypePlugins={bubbles ? [splitReply] : []} components={MARKDOWN_COMPONENTS}>
      {text}
    </Markdown>
  )
})

const ProseWithMentions = memo(function ProseWithMentions({ text, bubbles }: ProseProps) {
  useLanguage()
  const mentionable = useContext(TaskReferences)
  const rehypePlugins = useMemo(() => [
    [markMentions, mentionable], ...(bubbles ? [splitReply] : []),
  ] as ComponentProps<typeof Markdown>['rehypePlugins'], [mentionable, bubbles])
  return (
    <Markdown remarkPlugins={REMARK_PLUGINS} rehypePlugins={rehypePlugins} components={MARKDOWN_COMPONENTS}>
      {text}
    </Markdown>
  )
})

/** Text from a model. */
export const Prose = memo(function Prose(props: ProseProps) {
  return mayMention(props.text) ? <ProseWithMentions {...props} /> : <PlainProse {...props} />
})

const states = { working: 'working', done: 'done', failed: 'failed' } as const

/** Who does what for the lead; each person's result can be expanded. */
function Crew({ team, doing }: { team: Member[]; doing?: Turn['doing'] }) {
  const agents = useAgents()
  return (
    <ul className="crew" aria-label={t('Team')}>
      {team.map(({ agent, from, task, state, notes = [], text }, index) => (
        <li key={index} data-state={state}>
          <details>
            <summary>
              <Avatar agent={agent} size={26} busy={state === 'working'} />
              <strong>{agentOf(agents, agent).name}</strong>
              <small>{(state === 'working' && (doing?.[agent] ?? notes.at(-1))) || (from && state !== 'failed' ? t('asked by {name}', { name: agentOf(agents, from).name }) : t(states[state]))}</small>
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
              {text && (state === 'failed' ? <Trouble problem={text} /> : <Prose text={text} />)}
            </div>
          </details>
        </li>
      ))}
    </ul>
  )
}

export function CopyButton({ text }: { text: string }) {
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
