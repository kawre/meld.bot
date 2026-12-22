import type { CSSProperties } from 'react'

/** Trzy krople piszącego agenta: te same w rozmowie, pasku i kartach. */
export function Drops({ color }: { color: string }) {
  return (
    <svg className="reply-drops" width="48" height="30" viewBox="0 0 64 40" style={{ '--agent': color } as CSSProperties}>
      <g fill={color} filter="url(#meld)">
        <circle cx="32" cy="20" r="5.6" />
        <circle cx="32" cy="20" r="5.6" />
        <circle cx="32" cy="20" r="5.6" />
      </g>
    </svg>
  )
}
