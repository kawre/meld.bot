import { type KeyboardEvent, type PointerEvent, useEffect, useEffectEvent, useState } from 'react'
import { moved } from './threads'

const START = 5
type Held = { id: string; from: number; to: number; shift: number; size: number }
type Press = { id: string; row: HTMLElement; y: number }

/**
 * Dragging the items of a list with a mouse, or moving the focused one with Alt and the arrows. An item can hold a list
 * of its own, which goes along with it, so items differ in height. They change places only within their own list.
 */
export function useReorder(groupOf: (id: string) => string[], onArrange: (group: string[]) => void) {
  const [press, setPress] = useState<Press | null>(null)
  const [held, setHeld] = useState<Held | null>(null)
  const place = useEffectEvent((id: string, to: number) => {
    const ids = groupOf(id)
    if (ids.indexOf(id) !== to) onArrange(moved(ids, id, to))
  })
  const start = useEffectEvent((id: string) => groupOf(id).indexOf(id))

  useEffect(() => {
    if (!press) return
    const { id, row, y } = press
    const boxes = [...row.parentElement!.children].map((item) => item.getBoundingClientRect())
    const from = start(id)
    const own = boxes[from]
    const gap = boxes.length > 1 ? boxes[1].top - boxes[0].bottom : 0
    let now: Held | null = null
    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }
    /** The furthest place whose middle the dragged item has passed. */
    const placeAt = (shift: number) => {
      const middle = ({ top, bottom }: DOMRect) => (top + bottom) / 2
      if (shift > 0) return boxes.findLastIndex((box, at) => at === from || (at > from && own.bottom + shift > middle(box)))
      return boxes.findIndex((box, at) => at === from || (at < from && own.top + shift < middle(box)))
    }
    const move = (event: globalThis.PointerEvent) => {
      const shift = event.clientY - y
      if (!own || (!now && Math.abs(shift) < START)) return
      if (event.buttons === 0) return setPress(null)
      if (!now) addEventListener('click', swallow, true)
      now = { id, from, shift, size: own.height + gap, to: placeAt(shift) }
      setHeld(now)
    }
    const up = () => {
      if (now) place(id, now.to)
      setPress(null)
    }
    const cancel = () => setPress(null)
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || !now) return
      swallow(event)
      setPress(null)
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', cancel)
    addEventListener('blur', cancel)
    addEventListener('keydown', key, true)
    return () => {
      setHeld(null)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', cancel)
      removeEventListener('blur', cancel)
      removeEventListener('keydown', key, true)
      setTimeout(() => removeEventListener('click', swallow, true))
    }
  }, [press])

  return {
    held,
    /** `ids` are the items of the list this one is on. */
    of(id: string, ids: string[]) {
      const at = ids.indexOf(id)
      const own = held?.id === id
      const aside = held && !own && ids.includes(held.id) ? (at > held.from && at <= held.to ? -held.size : at < held.from && at >= held.to ? held.size : 0) : 0
      /** An item inside this one takes care of itself. */
      const inner = ({ target, currentTarget }: { target: EventTarget; currentTarget: HTMLElement }) => (target as Element).closest('li') !== currentTarget
      return {
        'data-held': own || undefined,
        style: held && (own || aside) ? { transform: `translateY(${own ? held.shift : aside}px)` } : undefined,
        onPointerDown(event: PointerEvent<HTMLElement>) {
          if (event.button === 0 && !event.ctrlKey && event.pointerType === 'mouse' && !inner(event)) setPress({ id, row: event.currentTarget, y: event.clientY })
        },
        onKeyDown(event: KeyboardEvent<HTMLElement>) {
          const to = event.altKey && !inner(event) ? { ArrowUp: at - 1, ArrowDown: at + 1 }[event.key] : undefined
          if (to === undefined) return
          event.preventDefault()
          if (to >= 0 && to < ids.length) onArrange(moved(ids, id, to))
        },
      }
    },
  }
}
