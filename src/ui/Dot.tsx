import type { CSSProperties } from 'react'
import type { DotProps } from '../design/contract'

/** A status dot. `ring` separates it from the face it lies on. */
export function Dot({ color, ring }: DotProps & { ring?: boolean }) {
  return <i className="ui-dot" data-ring={ring} style={color ? ({ '--dot-color': color } as CSSProperties) : undefined} />
}
