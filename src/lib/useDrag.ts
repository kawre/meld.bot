import { useEffect, useEffectEvent, useState, type PointerEvent, type RefObject } from 'react'
import { LEAD, type AgentId } from './agents'
import type { Place } from './layout'

export type Dragged = { kind: 'agent' | 'group'; id: string }
/**
 * Miejsce upuszczenia: przed `before` albo na końcu sekcji `place`. Grupy przestawia się tylko między sobą,
 * więc `place` mają puste. `into`: sekcja nie pokazuje swoich agentów. `onto`: z tym agentem powstanie nowa grupa.
 */
export type Spot = { place: Place; before?: string; into?: boolean; onto?: AgentId; pin?: boolean; pinIndex?: number }
export type Drag = Dragged & { x: number; y: number; spot: Spot | null }

const START = 5
const HOLD = 500
const EDGE = 28
/** Jak daleko od brzegu agenta zaczyna się jego środek, na którym upuszczenie tworzy grupę. */
const RIM = 0.3

type Slot = { id: string; top: number; bottom: number }
type Area = Slot & { group: boolean; closed: boolean; agents: Slot[] }

/**
 * Układ panelu z chwili podniesienia, we współrzędnych listy. Miejsce upuszczenia liczymy zawsze z niego,
 * a nie z tego, co widać: lista rozsuwa się pod kursorem i inaczej skakałaby tam i z powrotem.
 */
function survey(nav: HTMLElement): Area[] {
  const shift = nav.scrollTop - nav.getBoundingClientRect().top
  const slot = (element: HTMLElement, id: string): Slot => {
    const { top, bottom } = element.getBoundingClientRect()
    return { id, top: top + shift, bottom: bottom + shift }
  }
  return [...nav.querySelectorAll<HTMLElement>('[data-place]')].map((section) => ({
    ...slot(section, section.dataset.place!),
    group: section.dataset.group !== undefined,
    closed: section.querySelector('[aria-expanded="false"]') !== null,
    agents: [...section.querySelectorAll<HTMLElement>('[data-agent]')].map((agent) => slot(agent, agent.dataset.agent!)),
  }))
}

function spotAt(areas: Area[], { kind, id }: Dragged, line: number): Spot {
  if (kind === 'group') {
    const before = areas.find((area) => area.group && area.id !== id && line < (area.top + area.bottom) / 2)
    return { place: '', before: before?.id }
  }
  const end = areas.at(-1)!
  // Poniżej wszystkich grup jest puste miejsce, czyli wyjście z grupy.
  if (end.group && line > end.bottom + 14) return { place: 'main' }
  const area = areas.findLast(({ top }) => line >= top + 6) ?? areas[0]
  const place = area.id
  const others = area.agents.filter((agent) => agent.id !== id)
  if (area.group && (area.closed || area.agents.length === 0)) return { place, into: true }
  const held = areas.flatMap(({ agents }) => agents).find((agent) => agent.id === id)!
  for (const [at, { id: other, top, bottom }] of others.entries()) {
    const rim = (bottom - top) * (area.group ? 0.5 : RIM)
    if (line < top + rim) return { place, before: other }
    // Szpara zostaje po tej stronie, z której przyszedł agent, więc cel się nie rusza.
    if (line < bottom - rim) return { place, onto: other, before: held.top < top ? other : others[at + 1]?.id }
  }
  return { place }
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
    const fromPins = !!target.closest('.home')
    let { x, y } = press
    let state: 'waiting' | 'dragging' | 'over' = 'waiting'
    let frame = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let areas: Area[] = []

    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }
    /** Poza panelem nie ma miejsca, więc element wraca tam, skąd go podniesiono. */
    const spot = () => {
      const area = root.current!.getBoundingClientRect()
      if (x < area.left || x > area.right + EDGE || y < area.top || y > area.bottom) return null
      const nav = root.current!.querySelector('nav')!
      const view = nav.getBoundingClientRect()
      if (item?.kind === 'agent') {
        const pins = root.current!.querySelector<HTMLElement>('.pinned-agents')
        const bounds = pins?.getBoundingClientRect()
        if (pins && bounds && y >= bounds.top && y < view.top) {
          if (x > area.right) return null
          const tiles = [...pins.querySelectorAll<HTMLElement>('.home')]
          // Pozycje pól bez animowanego przesunięcia kafelków.
          const localY = y - bounds.top + pins.scrollTop
          const at = tiles.findIndex((tile) => {
            return localY < tile.offsetTop || (localY <= tile.offsetTop + tile.offsetHeight &&
              x - bounds.left <= tile.offsetLeft + tile.offsetWidth * (fromPins ? 1 : .5))
          })
          return { place: '', pin: true, pinIndex: at < 0 ? tiles.length : at }
        }
        if (fromPins) {
          if (item.id === LEAD || y < view.top || y > view.bottom || x > area.right) return null
          const line = y - view.top + nav.scrollTop
          const group = areas.find((a) => a.group && line >= a.top && line <= a.bottom)
          return { place: group?.id ?? '', pin: false, into: !!group }
        }
      }
      return spotAt(areas, item!, Math.min(view.bottom, Math.max(view.top, y)) - view.top + nav.scrollTop)
    }
    const update = () => setDrag({ ...item!, x, y, spot: spot() })
    // Przy krawędzi listy przewija się ona sama, tym szybciej, im bliżej brzegu.
    const scroll = () => {
      const nav = root.current!.querySelector('nav')!
      const { top, bottom } = nav.getBoundingClientRect()
      const pins = root.current!.querySelector<HTMLElement>('.pinned-agents')
      if (pins && item?.kind === 'agent' && y < top) {
        const box = pins.getBoundingClientRect()
        const previous = pins.scrollTop
        pins.scrollTop += y < box.top + EDGE ? -5 : y > box.bottom - EDGE ? 5 : 0
        if (previous !== pins.scrollTop) update()
      }
      const speed = y < top ? 0 : Math.max(0, y - bottom + EDGE) - Math.max(0, top + EDGE - y)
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
        areas = survey(root.current!.querySelector('nav')!)
        document.documentElement.dataset.dragging = ''
        addEventListener('click', swallow, true)
        frame = requestAnimationFrame(scroll)
      }
      // Przycisk puszczono poza oknem i zdarzenie o tym nie dotarło.
      if (event.buttons === 0) return setPress(null)
      update()
    }
    const up = (event: globalThis.PointerEvent) => {
      ;({ clientX: x, clientY: y } = event)
      const place = state === 'dragging' && spot()
      finish()
      if (place) drop(item!, place)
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
