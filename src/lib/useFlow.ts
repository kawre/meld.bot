import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Drag } from './useDrag'

const EASE = 'cubic-bezier(0.25, 0.9, 0.3, 1)'
const TIME = 260

export type FlowPlace = { left: number; top: number; height: number }
export type FlowState = { mode: unknown; width: number; places: Map<string, FlowPlace>; drag: Drag | null }

/** Records the current position and height of every visible flow block and row in list coordinates. */
export function measureFlow(nav: HTMLElement): Map<string, FlowPlace> {
  const places = new Map<string, FlowPlace>()
  for (const block of nav.querySelectorAll<HTMLElement>(':scope > [data-flow]')) {
    if (block.offsetHeight === 0) continue
    places.set(block.dataset.flow!, { left: block.offsetLeft, top: block.offsetTop, height: block.offsetHeight })
    for (const row of block.querySelectorAll<HTMLElement>('[data-flow]')) {
      places.set(row.dataset.flow!, {
        left: block.offsetLeft + row.offsetLeft,
        top: block.offsetTop + row.offsetTop,
        height: row.offsetHeight,
      })
    }
  }
  return places
}

/** Keeps the saved positions in sync when the list changes width without a React render (e.g. sidebar transition or resize). */
export function syncFlow(nav: HTMLElement, state: FlowState): FlowState {
  return { ...state, width: nav.clientWidth, places: measureFlow(nav) }
}

/** Computes the next snapshot and animates each visible item from its previous spot unless the layout mode, width, or motion preference calls for a reset. */
export function stepFlow(
  nav: HTMLElement,
  previous: FlowState,
  drag: Drag | null,
  mode: unknown,
  reducedMotion = false,
): FlowState {
  const { places: old, drag: dragged, mode: before, width: beforeWidth } = previous
  const width = nav.clientWidth
  const places = new Map<string, FlowPlace>()
  const still = before !== mode || beforeWidth !== width || old.size === 0 || reducedMotion
  const landed = drag ? null : dragged

  const none = { left: 0, top: 0 }
  const glide = (element: Element, frames: Keyframe[]) => element.animate(frames, { duration: TIME, easing: EASE, composite: 'add' })
  /** Returns how far the item has moved within the list; `carried` is the offset of the section it lies in. */
  const settle = (element: HTMLElement, id: string, left: number, top: number, carried = none) => {
    const height = element.offsetHeight
    const was = old.get(id)
    places.set(id, { left, top, height })
    if (still || drag?.id === id) return none
    if (landed?.id === id) {
      element.animate([{ scale: '0.97' }, { scale: '1' }], { duration: TIME, easing: EASE })
      return none
    }
    if (!was) {
      element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TIME, easing: EASE })
      return none
    }
    const moved = { left: was.left - left, top: was.top - top }
    const x = moved.left - carried.left
    const y = moved.top - carried.top
    if (x !== 0 || y !== 0) glide(element, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }])
    const back = element.querySelector(':scope > .group-back')
    if (back && was.height !== height) glide(back, [{ bottom: `${height - was.height}px` }, { bottom: '0px' }])
    return moved
  }

  for (const block of nav.querySelectorAll<HTMLElement>(':scope > [data-flow]')) {
    // A hidden section has nowhere to come from, so it appears in place.
    if (block.offsetHeight === 0) continue
    const carried = settle(block, block.dataset.flow!, block.offsetLeft, block.offsetTop)
    for (const row of block.querySelectorAll<HTMLElement>('[data-flow]')) {
      settle(row, row.dataset.flow!, block.offsetLeft + row.offsetLeft, block.offsetTop + row.offsetTop, carried)
    }
  }

  return { mode, width, places, drag }
}

/**
 * The list moves smoothly to a new layout: each item glides from its old place, and the dropped one settles in the previewed spot.
 * Movements add up (`composite: 'add'`), so another change during the previous one does not jerk.
 */
export function useFlow(root: RefObject<HTMLElement | null>, drag: Drag | null, mode: unknown, key?: unknown) {
  const last = useRef<FlowState>({ mode, width: 0, places: new Map(), drag })
  const scrolled = useRef(0)

  useEffect(() => {
    const nav = root.current?.querySelector('nav')
    if (!nav || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      last.current = syncFlow(nav, last.current)
    })
    observer.observe(nav)
    const scroll = () => {
      scrolled.current = nav.scrollTop
    }
    nav.addEventListener('scroll', scroll)
    return () => {
      observer.disconnect()
      nav.removeEventListener('scroll', scroll)
    }
  }, [mode])

  useLayoutEffect(() => {
    const nav = root.current!.querySelector('nav')!
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const slipped = last.current.mode === mode && nav.matches('.tiles') ? scrolled.current - nav.scrollTop : 0
    last.current = stepFlow(nav, last.current, drag, mode, reducedMotion)
    scrolled.current = nav.scrollTop
    if (slipped <= 0 || reducedMotion) return
    for (const block of nav.children) {
      block.animate([{ transform: `translateY(${-slipped}px)` }, { transform: 'none' }], { duration: TIME, easing: EASE, composite: 'add' })
    }
  }, [drag, mode, key])
}
