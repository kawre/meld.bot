import { useEffect, useRef, useState } from 'react'

/** An element that expands on mouse hover, and on a click with touch or the keyboard. */
export function useIsland() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // A short delay, so the card does not flicker when the cursor is just passing by.
  const later = (value: boolean, delay: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpen(value), delay)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    if (!open) return
    const outside = ({ target }: PointerEvent) => !root.current?.contains(target as Node) && setOpen(false)
    const escape = ({ key }: KeyboardEvent) => key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return {
    open,
    root,
    close() {
      clearTimeout(timer.current)
      setOpen(false)
    },
    /** For the whole expandable element. */
    area: {
      ref: root,
      'data-open': open,
      onPointerEnter: ({ pointerType }: React.PointerEvent) => pointerType === 'mouse' && later(true, 90),
      onPointerLeave: ({ pointerType }: React.PointerEvent) => pointerType === 'mouse' && later(false, 180),
      onBlur: ({ relatedTarget }: React.FocusEvent) => relatedTarget && !root.current?.contains(relatedTarget) && setOpen(false),
    },
    /** For the button that is always visible. */
    head: {
      'aria-expanded': open,
      onPress({ nativeEvent, detail }: React.MouseEvent) {
        clearTimeout(timer.current)
        // The mouse has already expanded the card by hovering, so a click does not fold it.
        const mouse = detail > 0 && (nativeEvent as globalThis.PointerEvent).pointerType === 'mouse'
        setOpen(mouse || !open)
      },
    },
  }
}
