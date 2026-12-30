import type { Feeling } from '../../types'
import type { CSSProperties } from 'react'
import { calm, moods, PAPER } from './values'

type Props = { color: string; working?: boolean; feeling?: Feeling; inFace?: boolean }

/** The three drops of a writing agent: the same in the chat and in the panel. App renders the `meld` filter. */
export function Drops({ color, working = true, feeling: event, inFace }: Props) {
  const feeling = event?.kind ?? ''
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
      <g key={event?.at}>
        <g fill={color} filter="url(#meld)">
          <circle cx="32" cy="20" r="5.6" />
          <circle cx="32" cy="20" r="5.6" />
          <circle cx="32" cy="20" r="5.6" />
        </g>
        {!inFace && (
          <g className="bloub-peek" fill={PAPER}>
            <ellipse cx="28.6" cy="20.4" rx="1.7" ry="2.7" />
            <ellipse cx="35.4" cy="20.4" rx="1.7" ry="2.7" />
          </g>
        )}
      </g>
    </svg>
  )
}
