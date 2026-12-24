import { useLayoutEffect, useRef } from 'react'
import { t } from '../i18n'
import { useStored } from '../lib/useStored'

const panels = {
  left: { saved: 'meldbot.sidebarWidth', width: '--sidebar-width', label: 'Width of the agents panel', controls: 'history', initial: 280, min: 224, max: 480 },
  right: { saved: 'meldbot.asideWidth', width: '--aside-width', label: 'Width of the chat panel', controls: 'aside', initial: 300, min: 260, max: 640 },
  /** The chat beside a board, in the same place as the panel of a chat. */
  board: { saved: 'meldbot.boardChatWidth', width: '--aside-width', label: 'Width of the chat', controls: 'aside', initial: 380, min: 300, max: 640 },
} as const

function clampPanel(side: keyof typeof panels, next: number) {
  const { min, max } = panels[side]
  return Math.round(Math.max(min, Math.min(max, next)))
}

export function readSavedWidth(side: keyof typeof panels) {
  const { saved, initial } = panels[side]
  try {
    const raw = localStorage.getItem(saved)
    const parsed: unknown = raw === null ? initial : JSON.parse(raw)
    return clampPanel(side, typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : initial)
  } catch {
    return clampPanel(side, initial)
  }
}

export function applySidebarWidth(app: HTMLElement | null) {
  if (!app || app.style.getPropertyValue('--sidebar-width')) return
  app.style.setProperty('--sidebar-width', `${readSavedWidth('left')}px`)
}

/** While dragging we change only CSS. The width is saved once the handle is released. */
export function PanelResize({ side }: { side: keyof typeof panels }) {
  const { saved, width: variable, label, controls, initial, min, max } = panels[side]
  const [width, save] = useStored<number>(saved, initial)
  const clamp = (next: number) => clampPanel(side, next)
  /** To the right the left panel grows and the right one shrinks. */
  const way = side === 'left' ? 1 : -1
  const handle = useRef<HTMLDivElement>(null)
  const drag = useRef<{ from: number; start: number; width?: number } | null>(null)

  useLayoutEffect(() => {
    const app = handle.current!.closest<HTMLElement>('.app')!
    app.style.setProperty(variable, `${clamp(width)}px`)
    // Right and board share --aside-width, so they must clear it on unmount; left owns --sidebar-width alone.
    return side === 'left' ? undefined : () => { app.style.removeProperty(variable) }
  }, [side, width, variable])

  return (
    <div
      ref={handle}
      className="panel-resize"
      data-side={side}
      role="separator"
      aria-label={t(label)}
      aria-controls={controls}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamp(width)}
      title={t('Drag to change the width. Double-click to restore the default.')}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return
        const el = event.currentTarget
        el.setPointerCapture(event.pointerId)
        // In a small window the panel may be narrower than the saved width.
        drag.current = { from: event.clientX, start: document.getElementById(controls)!.clientWidth }
      }}
      onPointerMove={(event) => {
        if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        drag.current.width = clamp(drag.current.start + way * (event.clientX - drag.current.from))
        event.currentTarget.closest<HTMLElement>('.app')!.style.setProperty(variable, `${drag.current.width}px`)
      }}
      onLostPointerCapture={() => {
        if (drag.current?.width) save(drag.current.width)
        drag.current = null
      }}
      onDoubleClick={() => save(initial)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 32 : 8
        if (event.key === 'ArrowLeft') save(clamp(width - way * step))
        else if (event.key === 'ArrowRight') save(clamp(width + way * step))
        else if (event.key === 'Home') save(min)
        else if (event.key === 'End') save(max)
        else if (event.key === 'Enter') save(initial)
        else return
        event.preventDefault()
      }}
    />
  )
}
