import { useEffect, useEffectEvent, type RefObject } from 'react'

/** Zamyka otwarte menu kliknięciem poza nim albo klawiszem Esc. */
export function useDismiss(open: boolean, area: RefObject<HTMLElement | null>, onClose: () => void) {
  const dismiss = useEffectEvent((event: Event) => {
    if (event instanceof KeyboardEvent ? event.key === 'Escape' : !area.current?.contains(event.target as Node)) onClose()
  })
  useEffect(() => {
    if (!open) return
    const listener = (event: Event) => dismiss(event)
    addEventListener('pointerdown', listener)
    addEventListener('keydown', listener)
    return () => {
      removeEventListener('pointerdown', listener)
      removeEventListener('keydown', listener)
    }
  }, [open])
}
