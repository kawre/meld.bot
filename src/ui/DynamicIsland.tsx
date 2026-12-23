import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import type { useIsland } from '../lib/useIsland'
import { Press } from './Press'

type Props = {
  state: ReturnType<typeof useIsland>
  anchor: 'top-center' | 'top-right' | 'bottom-left'
  className: string
  label: string
  trigger: ReactNode
  extra?: ReactNode
  children: ReactNode
}

/** Treść ma docelowe wymiary od początku. Tylko tło rośnie od krawędzi przycisku. */
export function DynamicIsland({ state, anchor, className, label, trigger, extra, children }: Props) {
  const { open, area, head, root } = state
  const button = useRef<HTMLDivElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    const frame = root.current!
    const compact = button.current!
    const measure = () => {
      frame.style.setProperty('--compact-width', `${compact.offsetWidth + 2}px`)
      frame.style.setProperty('--compact-height', `${compact.offsetHeight + 2}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(compact)
    return () => observer.disconnect()
  }, [root])

  return (
    <div className={`dynamic-island ${className}`} data-anchor={anchor} {...area}>
      <div className="island-trigger" ref={button}>
        <Press label={label} aria-controls={id} {...head}>{trigger}</Press>
      </div>
      {extra && <div className="island-extra" inert={!open}>{extra}</div>}
      <div className="island-content" id={id} inert={!open}>{children}</div>
    </div>
  )
}
