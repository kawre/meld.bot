import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { COMMON, looksLikeEmoji, USER } from '../../core/reactions.js'
import { t } from '../i18n'
import { agentOf, useAgents } from '../lib/agents'
import { momentOf } from '../lib/sent'
import { useDismiss } from '../lib/useDismiss'
import { Field } from '../ui/Field'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'

type PillsProps = {
  reactions: Record<string, string>
  /** Reactions that were there when the bubble appeared; only later ones move. */
  had?: Record<string, string>
  /** Missing when the message cannot be changed. */
  onRemove?(emoji: string): void
}

/** Small pills on the lower edge of a bubble. */
export function Pills({ reactions, had, onRemove }: PillsProps) {
  const agents = useAgents()
  return (
    <div className="reactions">
      {Object.entries(reactions).map(([who, emoji]) => {
        const fresh = had?.[who] !== emoji
        if (who === USER && onRemove) {
          const label = t('Your reaction {emoji}. Remove it', { emoji })
          return <Press key={who + emoji} className="reaction" data-new={fresh} label={label} title={label} onPress={() => onRemove(emoji)}>{emoji}</Press>
        }
        const label = who === USER ? t('Your reaction {emoji}', { emoji }) : t('{name} reacted {emoji}', { name: agentOf(agents, who).name, emoji })
        return <span key={who + emoji} className="reaction" data-new={fresh} role="img" aria-label={label} title={label}>{emoji}</span>
      })}
    </div>
  )
}

/** Which message the row of emoji is open for, and where it was opened from. */
export type Picking = {
  id: string
  from: HTMLElement
  /** Opened by a long press: the row goes below, clear of the selection tools, and takes no focus. */
  touch: boolean
}

const HOLD = 450
/** A finger that moves farther than this is scrolling or selecting. */
const SLACK = 10

/**
 * A long press on a bubble. Nothing is prevented, so that the system can still select and copy the text.
 */
export function useHold(open?: (element: HTMLElement) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const start = useRef({ x: 0, y: 0 })
  const drop = () => clearTimeout(timer.current)
  useEffect(() => drop, [])
  if (!open) return {}
  return {
    onPointerDown({ pointerType, clientX: x, clientY: y, currentTarget }: PointerEvent<HTMLElement>) {
      if (pointerType !== 'touch') return
      drop()
      start.current = { x, y }
      timer.current = setTimeout(() => open(currentTarget), HOLD)
    },
    onPointerMove({ clientX, clientY }: PointerEvent) {
      if (Math.hypot(clientX - start.current.x, clientY - start.current.y) > SLACK) drop()
    },
    onPointerUp: drop,
    onPointerCancel: drop,
  }
}

const GAP = 6
const EDGE = 8

type PickerProps = Picking & {
  at?: number
  /** The user's reaction now. */
  current?: string
  /** The bubble is on the right. */
  mine: boolean
  onPick(emoji: string): void
  onClose(): void
}

/** Six common emoji and a field for any other. */
export function Picker({ at, from, touch, current, mine, onPick, onClose }: PickerProps) {
  const box = useRef<HTMLDivElement>(null)
  const [typing, setTyping] = useState(false)
  const [, redraw] = useState(0)

  // In the body, because the chat panel would otherwise hold a fixed element inside itself.
  useLayoutEffect(() => {
    const at = from.getBoundingClientRect()
    const { style, offsetWidth: width, offsetHeight: height } = box.current!
    const above = at.top - height - GAP
    const below = at.bottom + GAP
    const top = touch ? (below + height > innerHeight - EDGE ? above : below) : above < EDGE ? below : above
    style.top = `${Math.max(EDGE, Math.min(top, innerHeight - height - EDGE))}px`
    style.left = `${Math.max(EDGE, Math.min(mine ? at.right - width : at.left, innerWidth - width - EDGE))}px`
  })

  useLayoutEffect(() => {
    if (!touch) box.current!.querySelector('button')!.focus({ preventScroll: true })
  }, [])

  function close(refocus: boolean) {
    onClose()
    if (refocus && !touch) from.focus({ preventScroll: true })
  }
  useDismiss(true, box, () => close(false))
  const leave = useEffectEvent(onClose)
  useEffect(() => {
    const wheeled = ({ target }: Event) => !box.current?.contains(target as Node) && leave()
    // The keyboard of a phone changes only the height.
    let width = innerWidth
    const moved = () => redraw((count) => count + 1)
    const resized = () => (innerWidth === width ? moved() : leave())
    addEventListener('wheel', wheeled, { passive: true })
    addEventListener('resize', resized)
    // The chat may scroll on its own, e.g. to its end; the row stays with its message.
    addEventListener('scroll', moved, true)
    return () => {
      removeEventListener('wheel', wheeled)
      removeEventListener('resize', resized)
      removeEventListener('scroll', moved, true)
    }
  }, [])

  function pick(emoji: string) {
    close(true)
    onPick(emoji)
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event
    if (key === 'Escape' || key === 'Tab') close(true)
    // In the field, the arrows move the cursor.
    else if ((event.target as Element).tagName === 'INPUT') return
    else {
      const buttons = [...box.current!.querySelectorAll('button')]
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (key === 'ArrowRight' || key === 'ArrowDown') buttons[(at + 1) % buttons.length].focus()
      else if (key === 'ArrowLeft' || key === 'ArrowUp') buttons.at(at < 1 ? -1 : at - 1)!.focus()
      else if (key === 'Home') buttons[0].focus()
      else if (key === 'End') buttons.at(-1)!.focus()
      else return
    }
    event.preventDefault()
    // Esc closes the row alone, not what lies beneath it.
    event.stopPropagation()
  }

  return createPortal(
    <div ref={box} className="picker-row" role="toolbar" aria-label={t('Reactions')} onKeyDown={onKeyDown}>
      {touch && at && <time dateTime={new Date(at).toISOString()}>{momentOf(at)}</time>}
      {typing ? (
        <Field
          size="small"
          autoFocus
          label={t('Other emoji')}
          placeholder={t('Type or paste an emoji')}
          autoComplete="off"
          // An emoji arrives in one piece, so it needs no confirmation.
          onChange={({ target }) => looksLikeEmoji(target.value) && pick(target.value)}
        />
      ) : (
        <>
          {COMMON.map((emoji) => (
            <Press key={emoji} className="emoji" label={emoji} pressed={emoji === current} onPress={() => pick(emoji)}>{emoji}</Press>
          ))}
          <Round icon="add" label={t('Other emoji')} onPress={() => setTyping(true)} />
        </>
      )}
    </div>,
    document.body,
  )
}
