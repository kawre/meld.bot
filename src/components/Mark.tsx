/** Two merging drops: the logo and, with `thinking`, also the work indicator. */
export function Mark({ size, thinking = false }: { size: number; thinking?: boolean }) {
  return (
    <svg
      className={thinking ? 'mark is-thinking' : 'mark'}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="currentColor"
      aria-hidden="true"
    >
      <g filter="url(#meld)">
        <circle className="mark-a" cx="19" cy="29" r="14" />
        <circle className="mark-b" cx="34.5" cy="14" r="9" />
      </g>
    </svg>
  )
}

/** A shared filter, rendered once in App. */
export function MarkFilter() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="meld" filterUnits="userSpaceOnUse" x="-8" y="-8" width="80" height="64">
        <feGaussianBlur stdDeviation="2.8" />
        <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 14 -6" />
      </filter>
    </svg>
  )
}
