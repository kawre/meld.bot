import type { CSSProperties } from 'react'
import type { DotProps } from '../design/contract'

/** Kropka stanu. `ring` oddziela ją od twarzy, na której leży. */
export function Dot({ color, ring }: DotProps & { ring?: boolean }) {
  return <i className="ui-dot" data-ring={ring} style={color ? ({ '--dot-color': color } as CSSProperties) : undefined} />
}
