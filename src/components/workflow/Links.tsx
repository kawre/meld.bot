import { memo } from 'react'
import { linkPath, type Point } from '../../lib/flow/geometry'
import type { FlowLink, FlowRun } from '../../types'

/** How far the work has got along a link. */
export type Progress = 'done' | 'open' | undefined
export function progressOf({ from, to, when }: FlowLink, run?: FlowRun): Progress {
  const before = run?.steps[from]
  if (before?.state !== 'done' || (when && before.answer !== when)) return undefined
  return run?.steps[to]?.state === 'working' ? 'open' : 'done'
}

type Props = {
  id: string
  fromX: number
  fromY: number
  toX: number
  toY: number
  via?: Point[]
  progress?: Progress
  selected?: boolean
}

/** One link. The coordinates come separately, so that only what moves is drawn again. */
export const Link = memo(function Link({ id, fromX, fromY, toX, toY, via, progress, selected }: Props) {
  const way = linkPath({ x: fromX, y: fromY }, { x: toX, y: toY }, via)
  return (
    <g className="flow-link" data-link={id} data-progress={progress} data-selected={selected || undefined}>
      <path className="flow-link-line" d={way} />
      <path className="flow-link-done" d={way} pathLength={1} />
      <circle cx={toX} cy={toY} r={3.5} />
    </g>
  )
})
