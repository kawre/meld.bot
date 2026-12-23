import { useEffect, useRef, useState } from 'react'

/** Element, który rozwija się po najechaniu myszą, a na dotyku i z klawiatury po kliknięciu. */
export function useIsland() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // Krótka zwłoka, żeby karta nie migała, gdy kursor tylko przelatuje.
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
    /** Dla całego rozwijanego elementu. */
    area: {
      ref: root,
      'data-open': open,
      onPointerEnter: ({ pointerType }: React.PointerEvent) => pointerType === 'mouse' && later(true, 90),
      onPointerLeave: ({ pointerType }: React.PointerEvent) => pointerType === 'mouse' && later(false, 180),
      onBlur: ({ relatedTarget }: React.FocusEvent) => relatedTarget && !root.current?.contains(relatedTarget) && setOpen(false),
    },
    /** Dla przycisku, który widać zawsze. */
    head: {
      'aria-expanded': open,
      onPress({ nativeEvent, detail }: React.MouseEvent) {
        clearTimeout(timer.current)
        // Mysz już rozwinęła kartę samym najechaniem, więc klik jej nie zwija.
        const mouse = detail > 0 && (nativeEvent as globalThis.PointerEvent).pointerType === 'mouse'
        setOpen(mouse || !open)
      },
    },
  }
}
