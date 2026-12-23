import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Drag } from './useDrag'

const EASE = 'cubic-bezier(0.25, 0.9, 0.3, 1)'
const TIME = 260

/**
 * The list moves smoothly to a new layout: each item glides from its old place, and the dropped one settles in the previewed spot.
 * Movements add up (`composite: 'add'`), so another change during the previous one does not jerk.
 */
export function useFlow(root: RefObject<HTMLElement | null>, drag: Drag | null, mode: unknown) {
  const last = useRef({ mode, places: new Map<string, { left: number; top: number; height: number }>(), drag })

  useLayoutEffect(() => {
    const nav = root.current!.querySelector('nav')!
    const { places: old, drag: dragged, mode: before } = last.current
    const places: typeof old = new Map()
    last.current = { mode, places, drag }
    const still = before !== mode || old.size === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches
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
  })
}
