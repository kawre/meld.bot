import type { CSSProperties } from 'react'
import { drawings } from '../design/drawings'
import { hexOf, markOf } from '../lib/marks'
import type { ThreadLook } from '../types'

export const Glyph = ({ icon, size }: { icon: string; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={size < 15 ? 2.25 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={drawings[icon] ?? drawings.chat} />
  </svg>
)

/** What a thread is recognized by everywhere: its icon on a tile of its colour. */
export function ThreadIcon({ look, size = 36 }: { look: ThreadLook; size?: number }) {
  const { icon, color } = markOf(look)
  return (
    <span className="thread-icon" aria-hidden="true" style={{ '--tone': hexOf(color), '--tile': `${size}px` } as CSSProperties}>
      <Glyph icon={icon} size={Math.round(size * 0.54)} />
    </span>
  )
}
