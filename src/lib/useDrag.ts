import { useEffect, useEffectEvent, useState, type PointerEvent, type RefObject } from 'react'
import type { Place } from './layout'

export type Dragged = { kind: 'agent' | 'group'; id: string }
/** Miejsce upuszczenia: przed `before` albo na końcu. Grupy przestawia się tylko między sobą, więc `place` mają puste. */
export type Spot = { place: Place; before?: string }
export type Drag = Dragged & { x: number; y: number; spot: Spot | null }

const START = 5
const HOLD = 500
const EDGE = 28

/**
 * Gdzie wyląduje element upuszczony w tym punkcie. Czyta układ z drzewa: `data-place` to sekcja,
 * `data-group` grupa, a `data-agent` agent. Poza panelem nie ma miejsca, więc upuszczenie nic nie zmienia.
 */
function spotAt(root: HTMLElement, { kind }: Dragged, x: number, y: number): Spot | null {
  const area = root.getBoundingClientRect()
  if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null
  const view = root.querySelector('nav')!.getBoundingClientRect()
  const line = Math.min(view.bottom, Math.max(view.top, y))
  const upper = (element: Element) => {
    const { top, height } = element.getBoundingClientRect()
    return line < top + height / 2
  }
  if (kind === 'group') {
    const before = [...root.querySelectorAll<HTMLElement>('[data-group]')].find(upper)
    return { place: '', before: before?.dataset.group }
  }
  const distance = (element: Element) => {
    const { top, bottom } = element.getBoundingClientRect()
    return Math.max(top - line, line - bottom, 0)
  }
  const [section] = [...root.querySelectorAll<HTMLElement>('[data-place]')].sort((a, b) => distance(a) - distance(b))
  const before = [...section.querySelectorAll<HTMLElement>('[data-agent]')].find(upper)
  return { place: section.dataset.place!, before: before?.dataset.agent }
}

/** Przeciąganie myszą i przytrzymanie palcem. Samo kliknięcie zostaje zwykłym kliknięciem. */
export function useDrag(
  root: RefObject<HTMLElement | null>,
  onDrop: (item: Dragged, spot: Spot) => void,
  onHold: (target: Element, x: number, y: number) => void,
) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const drop = useEffectEvent(onDrop)
  const hold = useEffectEvent(onHold)
  // Nasłuch zakłada efekt, bo tylko on ma zawsze aktualne funkcje z ostatniego renderu.
  const [press, setPress] = useState<{ item: Dragged | null; target: Element; touch: boolean; x: number; y: number } | null>(null)

  useEffect(() => {
    if (!press) return
    const { item, target, touch } = press
    let { x, y } = press
    let state: 'waiting' | 'dragging' | 'over' = 'waiting'
    let frame = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }
    const update = () => setDrag({ ...item!, x, y, spot: spotAt(root.current!, item!, x, y) })
    // Przy krawędzi listy przewija się ona sama, tym szybciej, im bliżej brzegu.
    const scroll = () => {
      const nav = root.current!.querySelector('nav')!
      const { top, bottom } = nav.getBoundingClientRect()
      const speed = Math.max(0, y - bottom + EDGE) - Math.max(0, top + EDGE - y)
      const before = nav.scrollTop
      nav.scrollTop += Math.max(-EDGE, Math.min(EDGE, speed)) / 3
      if (nav.scrollTop !== before) update()
      frame = requestAnimationFrame(scroll)
    }
    /** Koniec przeciągania; kliknięcie po puszczeniu przycisku nadal nie może otworzyć agenta. */
    const finish = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      delete document.documentElement.dataset.dragging
      state = 'over'
      setDrag(null)
    }
    const move = (event: globalThis.PointerEvent) => {
      if (state === 'over') return
      const far = Math.hypot(event.clientX - press.x, event.clientY - press.y) > (touch ? 10 : START)
      ;({ clientX: x, clientY: y } = event)
      if (state === 'waiting') {
        if (!far) return
        if (touch || !item) return setPress(null)
        state = 'dragging'
        document.documentElement.dataset.dragging = ''
        addEventListener('click', swallow, true)
        frame = requestAnimationFrame(scroll)
      }
      // Przycisk puszczono poza oknem i zdarzenie o tym nie dotarło.
      if (event.buttons === 0) return setPress(null)
      update()
    }
    const up = () => {
      const spot = state === 'dragging' && spotAt(root.current!, item!, x, y)
      finish()
      if (spot) drop(item!, spot)
      setPress(null)
    }
    const cancel = () => setPress(null)
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || state !== 'dragging') return
      swallow(event)
      finish()
    }
    if (touch) {
      timer = setTimeout(() => {
        state = 'over'
        addEventListener('click', swallow, true)
        hold(target, x, y)
      }, HOLD)
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', cancel)
    addEventListener('blur', cancel)
    addEventListener('keydown', key, true)
    return () => {
      finish()
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', cancel)
      removeEventListener('blur', cancel)
      removeEventListener('keydown', key, true)
      // Kliknięcie przychodzi tuż po puszczeniu przycisku, a po palcu z małym opóźnieniem.
      setTimeout(() => removeEventListener('click', swallow, true), touch ? 50 : 0)
    }
  }, [press])

  /** Bez `item` działa tylko przytrzymanie palcem. */
  const start = (event: PointerEvent, item: Dragged | null) => {
    if (event.button !== 0 || event.ctrlKey || !event.isPrimary) return
    setPress({ item, target: event.target as Element, touch: event.pointerType !== 'mouse', x: event.clientX, y: event.clientY })
  }
  return { drag, start }
}
