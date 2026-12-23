import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Drag } from './useDrag'

const EASE = 'cubic-bezier(0.25, 0.9, 0.3, 1)'
const TIME = 260

/**
 * Lista płynnie przechodzi do nowego układu: każdy element zjeżdża ze starego miejsca, a upuszczony osiada w podglądanym miejscu.
 * Ruchy się sumują (`composite: 'add'`), więc kolejna zmiana w trakcie poprzedniej nie szarpie.
 */
export function useFlow(root: RefObject<HTMLElement | null>, drag: Drag | null, mode: unknown) {
  const last = useRef({ mode, places: new Map<string, { top: number; height: number }>(), drag })
  const pins = useRef(new Map<string, { left: number; top: number }>())

  useLayoutEffect(() => {
    const nav = root.current!.querySelector('nav')!
    const { places: old, drag: dragged, mode: before } = last.current
    const places: typeof old = new Map()
    last.current = { mode, places, drag }
    const still = before !== mode || old.size === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches
    const landed = drag ? null : dragged

    const glide = (element: Element, frames: Keyframe[]) => element.animate(frames, { duration: TIME, easing: EASE, composite: 'add' })
    const previousPins = pins.current
    pins.current = new Map()
    for (const tile of root.current!.querySelectorAll<HTMLElement>('.pinned-agents > .home')) {
      const id = tile.dataset.agent!
      const left = tile.offsetLeft
      const top = tile.offsetTop
      pins.current.set(id, { left, top })
      if (still || drag?.id === id) continue
      const was = previousPins.get(id)
      if (landed?.id === id) {
        const box = tile.getBoundingClientRect()
        const x = landed.x - box.left - box.width / 2
        const y = landed.y - box.top - box.height / 2
        glide(tile, [{ transform: `translate(${x}px, ${y}px) scale(1.04)` }, { transform: 'none' }])
      } else if (was && (was.left !== left || was.top !== top)) {
        glide(tile, [{ transform: `translate(${was.left - left}px, ${was.top - top}px)` }, { transform: 'none' }])
      }
    }

    /** Zwraca, o ile element zjechał względem listy. */
    const settle = (element: HTMLElement, id: string, top: number, carried: number) => {
      const height = element.offsetHeight
      const was = old.get(id)
      places.set(id, { top, height })
      if (still || drag?.id === id) return 0
      if (landed?.id === id) {
        element.animate([{ scale: '0.97' }, { scale: '1' }], { duration: TIME, easing: EASE })
        return 0
      }
      if (!was) {
        element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TIME, easing: EASE })
        return 0
      }
      const y = was.top - top
      if (y !== carried) glide(element, [{ transform: `translateY(${y - carried}px)` }, { transform: 'none' }])
      const back = element.querySelector(':scope > .group-back')
      if (back && was.height !== height) glide(back, [{ bottom: `${height - was.height}px` }, { bottom: '0px' }])
      return y
    }

    for (const block of nav.querySelectorAll<HTMLElement>(':scope > [data-flow]')) {
      const carried = settle(block, block.dataset.flow!, block.offsetTop, 0)
      for (const row of block.querySelectorAll<HTMLElement>('[data-flow]')) {
        settle(row, row.dataset.flow!, block.offsetTop + row.offsetTop, carried)
      }
    }
  })
}
