import { useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../i18n'
import { taskId } from '../lib/chatTasks'
import { TaskReferences, taskStates } from '../lib/taskReferences'
import { useDismiss } from '../lib/useDismiss'
import type { TaskReference } from '../types'

const GAP = 6
const EDGE = 8
const OPENS = 120
const CLOSES = 160

export function TaskMention({ number, children }: { number: number; children?: ReactNode }) {
  const { references, focused, open: show } = useContext(TaskReferences)
  const task = references.find((one) => one.number === number)
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  const card = useRef<HTMLSpanElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const tip = useId()

  function turn(next: boolean, delay = 0) {
    clearTimeout(timer.current)
    if (delay) timer.current = setTimeout(() => setOpen(next), delay)
    else setOpen(next)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useDismiss(open, card, () => turn(false))

  if (!task) return children
  const id = taskId(number)
  const opens = show && focused !== id
  const go = (from: HTMLElement) => {
    turn(!opens)
    if (opens) show(id, from.closest('[id^="message-"]')?.id.slice('message-'.length))
  }
  return (
    <span
      ref={anchor}
      className="task-mention"
      tabIndex={0}
      role={opens ? 'button' : undefined}
      aria-describedby={open ? tip : undefined}
      onPointerEnter={({ pointerType }) => pointerType !== 'touch' && turn(true, OPENS)}
      onPointerLeave={({ pointerType }) => pointerType !== 'touch' && turn(false, CLOSES)}
      onFocus={() => turn(true)}
      onBlur={() => turn(false)}
      onClick={({ currentTarget }) => go(currentTarget)}
      onKeyDown={(event) => {
        if (!opens || !['Enter', ' '].includes(event.key)) return
        event.preventDefault()
        go(event.currentTarget)
      }}
    >
      {children}
      {open && <TaskCard id={tip} task={task} anchor={anchor} card={card} onLeave={() => turn(false)} />}
    </span>
  )
}

type CardProps = {
  id: string
  task: TaskReference
  anchor: RefObject<HTMLSpanElement | null>
  card: RefObject<HTMLSpanElement | null>
  onLeave(): void
}

function TaskCard({ id, task, anchor, card, onLeave }: CardProps) {
  const { number, title, state, program, project, model } = task

  function place() {
    const at = anchor.current!.getBoundingClientRect()
    const { style, offsetWidth: width, offsetHeight: height } = card.current!
    const above = at.top - height - GAP
    style.top = `${Math.max(EDGE, above < EDGE ? Math.min(at.bottom + GAP, innerHeight - height - EDGE) : above)}px`
    style.left = `${Math.max(EDGE, Math.min(at.left, innerWidth - width - EDGE))}px`
  }
  useLayoutEffect(place)
  const moved = useEffectEvent(place)
  const leave = useEffectEvent(onLeave)
  useEffect(() => {
    const onMove = () => moved()
    const onScroll = () => leave()
    addEventListener('scroll', onMove, true)
    addEventListener('resize', onMove)
    addEventListener('wheel', onScroll, { passive: true })
    addEventListener('touchmove', onScroll, { passive: true })
    return () => {
      removeEventListener('scroll', onMove, true)
      removeEventListener('resize', onMove)
      removeEventListener('wheel', onScroll)
      removeEventListener('touchmove', onScroll)
    }
  }, [])

  const details = [
    [t('Project'), project],
    [t('Model'), model?.slice(model.indexOf('/') + 1)],
    [t('Program'), program],
  ].filter(([, value]) => value)
  return createPortal(
    <span ref={card} id={id} className="task-card" role="tooltip">
      <span className="task-card-head">
        <span>#{number}</span>
        <span className="task-card-state" data-state={state}>{t(taskStates[state] ?? 'State unknown')}</span>
      </span>
      <strong>{title}</strong>
      {details.map(([label, value]) => <span key={label} className="task-card-detail"><span>{label}</span><span>{value}</span></span>)}
    </span>,
    document.body,
  )
}
