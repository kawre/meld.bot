import type { CSSProperties } from 'react'
import { calm, moods } from './values'

type Props = { color: string; working?: boolean; feeling?: string; inFace?: boolean }

/** The three drops of a writing agent: the same in the chat and in the panel. App renders the `meld` filter. */
export function Drops({ color, working = true, feeling = '', inFace }: Props) {
  const { reach, leap } = moods[feeling] ?? calm
  return (
    <svg
      className="bloub-drops"
      data-working={working}
      data-in-face={inFace}
      data-feeling={moods[feeling] && feeling}
      width="48"
      height="30"
      viewBox="0 0 64 40"
      style={{ '--agent': color, '--reach': reach, '--leap': leap } as CSSProperties}
    >
      <g fill={color} filter="url(#meld)">
        <circle cx="32" cy="20" r="5.6" />
        <circle cx="32" cy="20" r="5.6" />
        <circle cx="32" cy="20" r="5.6" />
      </g>
    </svg>
  )
}
