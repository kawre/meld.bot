import { useEffect, useEffectEvent, useState, type PointerEvent, type RefObject } from 'react'
import type { AgentId } from './agents'
import { LOOSE, type Place } from './layout'

export type Dragged = { kind: 'agent' | 'group'; id: string }
/**
 * The drop spot: before `before` or at the end of section `place`. Groups are only reordered among themselves,
 * so their `place` is empty. `into`: the section does not show its agents. `onto`: a new group will be made with this agent.
 */
export type Spot = { place: Place; before?: string; into?: boolean; onto?: AgentId }
export type Drag = Dragged & { x: number; y: number; spot: Spot | null }

const START = 5
const HOLD = 500
const EDGE = 28
/**
 * Over this distance the cursor catches up with the list, which empty tiles pushed away at the start. Upwards quickly, because the pinned area is there,
 * and downwards slowly, because otherwise the agent would first jump up.
 */
const CATCH = { up: 20, down: 120 }
/** How far from an agent's edge its middle begins, where a drop makes a group. */
const RIM = 0.3

type Slot = { id: string; top: number; bottom: number; middle: number }
/** `grid`: agents stand side by side, so the horizontal position counts too. */
type Area = Slot & { group: boolean; closed: boolean; grid: boolean; agents: Slot[] }

/**
 * The panel layout from the moment of lifting, in list coordinates. The drop spot is always computed from it,
 * not from what is visible: the list parts under the cursor and would otherwise jump back and forth.
 */
function survey(nav: HTMLElement): Area[] {
  const shift = nav.scrollTop - nav.getBoundingClientRect().top
  const slot = (element: HTMLElement, id: string): Slot => {
    const { top, bottom, left, right } = element.getBoundingClientRect()
    return { id, top: top + shift, bottom: bottom + shift, middle: (left + right) / 2 }
  }
  // Hidden sections are not a place.
  const sections = [...nav.querySelectorAll<HTMLElement>('[data-place]')].filter((section) => section.offsetHeight > 0)
  return sections.map((section) => ({
    ...slot(section, section.dataset.place!),
    group: section.dataset.group !== undefined,
    grid: section.dataset.grid !== undefined,
    closed: section.querySelector('[aria-expanded="false"]') !== null,
    agents: [...section.querySelectorAll<HTMLElement>('[data-agent]')].map((agent) => slot(agent, agent.dataset.agent!)),
  }))
}

function spotAt(areas: Area[], { kind, id }: Dragged, x: number, line: number): Spot {
  if (kind === 'group') {
    const before = areas.find((area) => area.group && area.id !== id && line < (area.top + area.bottom) / 2)
    return { place: '', before: before?.id }
  }
  const area = areas.findLast(({ top }) => line >= top + 6) ?? areas[0]
  const place = area.id
  const others = area.agents.filter((agent) => agent.id !== id)
  if (area.closed || area.agents.length === 0) return { place, into: true }
  if (area.grid) return { place, before: others.find(({ top, bottom, middle }) => line < top || (line <= bottom && x < middle))?.id }
  const held = areas.flatMap(({ agents }) => agents).find((agent) => agent.id === id)!
  for (const [at, { id: other, top, bottom }] of others.entries()) {
    const rim = (bottom - top) * (place === LOOSE ? RIM : 0.5)
    if (line < top + rim) return { place, before: other }
    // The gap stays on the side the agent came from, so the target does not move.
    if (line < bottom - rim) return { place, onto: other, before: held.top < top ? other : others[at + 1]?.id }
  }
  return { place }
}

/** Mouse dragging and holding with a finger. A click alone stays an ordinary click. */
export function useDrag(
  root: RefObject<HTMLElement | null>,
  onDrop: (item: Dragged, spot: Spot) => void,
  onHold: (target: Element, x: number, y: number) => void,
) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const drop = useEffectEvent(onDrop)
  const hold = useEffectEvent(onHold)
  // An effect adds the listeners, because only it always has the current functions from the last render.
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
    /** There is no spot outside the panel, so the item returns to where it was lifted from. */
    const spot = () => {
      const area = root.current!.getBoundingClientRect()
      if (x < area.left || x > area.right + EDGE || y < area.top || y > area.bottom) return null
      const nav = root.current!.querySelector('nav')!
      const view = nav.getBoundingClientRect()
      const line = y + pushed * Math.max(0, 1 - Math.abs(y - press.y) / (y < press.y ? CATCH.up : CATCH.down))
      return spotAt(areas, item!, x, Math.min(view.bottom, Math.max(view.top, line)) - view.top + nav.scrollTop)
    }
    const update = () => setDrag({ ...item!, x, y, spot: spot() })
    // Near the list's edge it scrolls by itself, faster the closer to the edge.
    const scroll = () => {
      const nav = root.current!.querySelector('nav')!
      const { top, bottom } = nav.getBoundingClientRect()
      const speed = Math.max(0, y - bottom + EDGE) - Math.max(0, top + EDGE - y)
      const before = nav.scrollTop
      nav.scrollTop += Math.max(-EDGE, Math.min(EDGE, speed)) / 3
      if (nav.scrollTop !== before) update()
      frame = requestAnimationFrame(scroll)
    }
    /** The end of dragging; a click after releasing the button still must not open the agent. */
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
        // The pinned section keeps its height until the drop, because the list would run from under the cursor when its last agent is gone.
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
      // The button was released outside the window and the event never arrived.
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
      // The click comes right after the button is released, and with a small delay after a finger.
      setTimeout(() => removeEventListener('click', swallow, true), touch ? 50 : 0)
    }
  }, [press])

  /** Without `item` only holding with a finger works. */
  const start = (event: PointerEvent, item: Dragged | null) => {
    if (event.button !== 0 || event.ctrlKey || !event.isPrimary) return
    setPress({ item, target: event.target as Element, touch: event.pointerType !== 'mouse', x: event.clientX, y: event.clientY })
  }
  return { drag, start }
}
