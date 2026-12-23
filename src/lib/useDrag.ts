import { useEffect, useEffectEvent, useState, type PointerEvent, type RefObject } from 'react'
import type { AgentId } from './agents'
import type { Place } from './layout'

export type Dragged = { kind: 'agent' | 'group'; id: string }
/**
 * Miejsce upuszczenia: przed `before` albo na końcu sekcji `place`. Grupy przestawia się tylko między sobą,
 * więc `place` mają puste. `into`: sekcja nie pokazuje swoich agentów. `onto`: z tym agentem powstanie nowa grupa.
 */
export type Spot = { place: Place; before?: string; into?: boolean; onto?: AgentId }
export type Drag = Dragged & { x: number; y: number; spot: Spot | null }

const START = 5
const HOLD = 500
const EDGE = 28
/**
 * Na takiej drodze kursor dogania listę, którą na początku odsunęło puste pole przypiętych. W górę szybko, bo tam ono jest,
 * a w dół powoli, bo inaczej agent najpierw przeskoczyłby w górę.
 */
const CATCH = { up: 20, down: 120 }
/** Jak daleko od brzegu agenta zaczyna się jego środek, na którym upuszczenie tworzy grupę. */
const RIM = 0.3

type Slot = { id: string; top: number; bottom: number; middle: number }
/** `enter`: od tej wysokości kursor jest w sekcji. `grid`: agenci stoją obok siebie, więc liczy się też położenie w poziomie. */
type Area = Slot & { enter: number; group: boolean; closed: boolean; grid: boolean; agents: Slot[] }

/**
 * Układ panelu z chwili podniesienia, we współrzędnych listy. Miejsce upuszczenia liczymy zawsze z niego,
 * a nie z tego, co widać: lista rozsuwa się pod kursorem i inaczej skakałaby tam i z powrotem.
 */
function survey(nav: HTMLElement): Area[] {
  const shift = nav.scrollTop - nav.getBoundingClientRect().top
  const slot = (element: HTMLElement, id: string): Slot => {
    const { top, bottom, left, right } = element.getBoundingClientRect()
    return { id, top: top + shift, bottom: bottom + shift, middle: (left + right) / 2 }
  }
  const areas = [...nav.querySelectorAll<HTMLElement>('[data-place]')].map((section) => ({
    ...slot(section, section.dataset.place!),
    enter: section.getBoundingClientRect().top + shift + 6,
    group: section.dataset.group !== undefined,
    grid: section.dataset.grid !== undefined,
    closed: section.querySelector('[aria-expanded="false"]') !== null,
    agents: [...section.querySelectorAll<HTMLElement>('[data-agent]')].map((agent) => slot(agent, agent.dataset.agent!)),
  }))
  // Pustego zespołu nie widać. Jego miejsce jest nad pierwszą grupą, do połowy jej nazwy.
  const at = areas.findIndex(({ id }) => id === 'main')
  if (areas[at].agents.length === 0) {
    const next = areas.at(at + 1)
    areas[at].enter = next ? next.top - 10 : areas[at - 1].bottom
    if (next) next.enter = next.top + 17
  }
  return areas
}

function spotAt(areas: Area[], { kind, id }: Dragged, x: number, line: number): Spot {
  if (kind === 'group') {
    const before = areas.find((area) => area.group && area.id !== id && line < (area.top + area.bottom) / 2)
    return { place: '', before: before?.id }
  }
  const area = areas.findLast(({ enter }) => line >= enter) ?? areas[0]
  const place = area.id
  const others = area.agents.filter((agent) => agent.id !== id)
  if (place !== 'main' && (area.closed || area.agents.length === 0)) return { place, into: true }
  if (area.grid) return { place, before: others.find(({ top, bottom, middle }) => line < top || (line <= bottom && x < middle))?.id }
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
    let { x, y } = press
    let state: 'waiting' | 'dragging' | 'over' = 'waiting'
    let frame = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let areas: Area[] = []
    let pushed = 0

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
      const line = y + pushed * Math.max(0, 1 - Math.abs(y - press.y) / (y < press.y ? CATCH.up : CATCH.down))
      return spotAt(areas, item!, x, Math.min(view.bottom, Math.max(view.top, line)) - view.top + nav.scrollTop)
    }
    const update = () => setDrag({ ...item!, x, y, spot: spot() })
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
      root.current?.style.removeProperty('--pinned-height')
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
        // Przypięci trzymają wysokość do upuszczenia, bo lista uciekłaby spod kursora, gdy zabraknie w nich ostatniego.
        const nav = root.current!.querySelector('nav')!
        const pinned = nav.querySelector<HTMLElement>('[data-grid]')
        root.current!.style.setProperty('--pinned-height', `${pinned?.offsetHeight ?? 0}px`)
        const grabbed = target.closest('[data-agent], [data-head]')!
        const from = grabbed.getBoundingClientRect().top
        document.documentElement.dataset.dragging = item.kind
        pushed = grabbed.getBoundingClientRect().top - from
        areas = survey(nav)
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
