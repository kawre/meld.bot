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

/** The content has its final size from the start. Only the background grows from the button's edge. */
export function DynamicIsland({ state, anchor, className, label, trigger, extra, children }: Props) {
  const { open, area, head, root } = state
  const button = useRef<HTMLDivElement>(null)
  const aside = useRef<HTMLDivElement>(null)
  const id = useId()
  const hasExtra = Boolean(extra)

  useLayoutEffect(() => {
    const frame = root.current!
    const compact = button.current!
    /** The background is expanding or folding right now. */
    const moving = () => frame.getAnimations({ subtree: true }).some(({ effect }) =>
      effect instanceof KeyframeEffect && effect.target === frame && effect.pseudoElement === '::before')
    const measure = () => {
      // A new name gets its size right away. Only expanding and folding are animated.
      if (!moving()) frame.dataset.still = ''
      frame.style.setProperty('--compact-width', `${compact.offsetWidth + 2}px`)
      frame.style.setProperty('--compact-height', `${compact.offsetHeight + 2}px`)
      frame.style.setProperty('--extra-width', `${aside.current?.offsetWidth ?? 0}px`)
      // Reading fixes the size before animations return.
      void getComputedStyle(frame, '::before').width
      delete frame.dataset.still
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(compact)
    if (aside.current) observer.observe(aside.current)
    return () => observer.disconnect()
  }, [root, hasExtra])

  return (
    <div className={`dynamic-island ${className}`} data-anchor={anchor} {...area}>
      <div className="island-trigger" ref={button}>
        <Press label={label} aria-controls={id} {...head}>{trigger}</Press>
      </div>
      {extra && <div className="island-extra" ref={aside} inert={!open}>{extra}</div>}
      <div className="island-content" id={id} inert={!open}>{children}</div>
    </div>
  )
}
