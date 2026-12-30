import { type KeyboardEvent, type PointerEvent, useEffect, useEffectEvent, useState } from 'react'
import { moved } from './threads'

const START = 5
type Held = { id: string; from: number; to: number; shift: number; step: number }

/** Dragging the rows of a list with a mouse, or moving the focused one with Alt and the arrows. Rows are all of the same height. */
export function useReorder(ids: string[], onArrange: (ids: string[]) => void) {
  const [press, setPress] = useState<{ id: string; row: HTMLElement; y: number } | null>(null)
  const [held, setHeld] = useState<Held | null>(null)
  const place = useEffectEvent((id: string, to: number) => {
    if (ids.indexOf(id) !== to) onArrange(moved(ids, id, to))
  })
  const start = useEffectEvent((id: string) => ids.indexOf(id))
  const last = useEffectEvent(() => ids.length - 1)

  useEffect(() => {
    if (!press) return
    const { id, row, y } = press
    const next = row.nextElementSibling ?? row.previousElementSibling
    const step = next ? Math.abs(next.getBoundingClientRect().top - row.getBoundingClientRect().top) : row.offsetHeight
    let now: Held | null = null
    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }
    const move = (event: globalThis.PointerEvent) => {
      const shift = event.clientY - y
      if (!now && Math.abs(shift) < START) return
      if (event.buttons === 0) return setPress(null)
      if (!now) addEventListener('click', swallow, true)
      const from = start(id)
      now = { id, from, step, shift, to: Math.max(0, Math.min(last(), from + Math.round(shift / step))) }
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
    of(id: string) {
      const at = ids.indexOf(id)
      const own = held?.id === id
      const aside = held && !own ? (at > held.from && at <= held.to ? -held.step : at < held.from && at >= held.to ? held.step : 0) : 0
      return {
        'data-held': own || undefined,
        style: held ? { transform: `translateY(${own ? held.shift : aside}px)` } : undefined,
        onPointerDown(event: PointerEvent<HTMLElement>) {
          if (event.button === 0 && !event.ctrlKey && event.pointerType === 'mouse') setPress({ id, row: event.currentTarget, y: event.clientY })
        },
        onKeyDown(event: KeyboardEvent) {
          const to = event.altKey ? { ArrowUp: at - 1, ArrowDown: at + 1 }[event.key] : undefined
          if (to === undefined) return
          event.preventDefault()
          if (to >= 0 && to < ids.length) onArrange(moved(ids, id, to))
        },
      }
    },
  }
}
