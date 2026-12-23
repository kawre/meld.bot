import { useLayoutEffect, useRef } from 'react'
import { useStored } from '../lib/useStored'

const initial = 280
const min = 224
const max = 480
const clamp = (width: number) => Math.round(Math.max(min, Math.min(max, width)))

/** Podczas przeciągania zmieniamy tylko CSS. Szerokość zapisujemy po puszczeniu uchwytu. */
export function SidebarResize() {
  const [width, save] = useStored('meldbot.sidebarWidth', initial)
  const handle = useRef<HTMLDivElement>(null)
  const drag = useRef<{ offset: number; width: number } | null>(null)

  useLayoutEffect(() => {
    const app = handle.current!.closest<HTMLElement>('.app')!
    app.style.setProperty('--sidebar-width', `${clamp(width)}px`)
    return () => { app.style.removeProperty('--sidebar-width') }
  }, [width])

  return (
    <div
      ref={handle}
      className="sidebar-resize"
      role="separator"
      aria-label="Szerokość panelu agentów"
      aria-controls="history"
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamp(width)}
      title="Przeciągnij, aby zmienić szerokość. Kliknij dwukrotnie, aby przywrócić domyślną."
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return
        const el = event.currentTarget
        el.setPointerCapture(event.pointerId)
        const current = el.getBoundingClientRect().left + el.offsetWidth / 2
        drag.current = { offset: event.clientX - current, width }
      }}
      onPointerMove={(event) => {
        if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        drag.current.width = clamp(event.clientX - drag.current.offset)
        event.currentTarget.closest<HTMLElement>('.app')!.style.setProperty('--sidebar-width', `${drag.current.width}px`)
      }}
      onLostPointerCapture={() => {
        if (drag.current) save(drag.current.width)
        drag.current = null
      }}
      onDoubleClick={() => save(initial)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 32 : 8
        if (event.key === 'ArrowLeft') save(clamp(width - step))
        else if (event.key === 'ArrowRight') save(clamp(width + step))
        else if (event.key === 'Home') save(min)
        else if (event.key === 'End') save(max)
        else if (event.key === 'Enter') save(initial)
        else return
        event.preventDefault()
      }}
    />
  )
}
