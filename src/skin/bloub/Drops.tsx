import type { CSSProperties } from 'react'

type Props = { color: string; working?: boolean; inFace?: boolean }

/** Trzy krople piszącego agenta: te same w rozmowie, pasku i kartach. Filtr `meld` renderuje App. */
export function Drops({ color, working = true, inFace }: Props) {
  return (
    <svg
      className="bloub-drops"
      data-working={working}
      data-in-face={inFace}
      width="48"
      height="30"
      viewBox="0 0 64 40"
      style={{ '--agent': color } as CSSProperties}
    >
      <g fill={color} filter="url(#meld)">
        <circle cx="32" cy="20" r="5.6" />
        <circle cx="32" cy="20" r="5.6" />
        <circle cx="32" cy="20" r="5.6" />
      </g>
    </svg>
  )
}
