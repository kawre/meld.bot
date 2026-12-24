import { memo } from 'react'
import { t } from '../../i18n'
import { along, drawn, linkCurve, linkId, type Point } from '../../lib/flow/geometry'
import type { FlowLink, FlowRun } from '../../types'
import { Round } from '../../ui/Round'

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
  progress?: Progress
  selected?: boolean
  onPick?(id: string): void
}

/** One link. The coordinates come separately, so that only what moves is drawn again. */
export const Link = memo(function Link({ id, fromX, fromY, toX, toY, progress, selected, onPick }: Props) {
  const way = drawn(linkCurve({ x: fromX, y: fromY }, { x: toX, y: toY }))
  return (
    <g className="flow-link" data-link={id} data-progress={progress} data-selected={selected || undefined}>
      <path className="flow-link-line" d={way} />
      <path className="flow-link-done" d={way} pathLength={1} />
      <circle cx={toX} cy={toY} r={3.5} />
      {onPick && <path className="flow-link-area" d={way} onPointerDown={(event) => {
        if (event.button !== 0) return
        event.stopPropagation()
        onPick(id)
      }} />}
    </g>
  )
})

/** The bin in the middle of the chosen link. */
export function CutLink({ link, from, to, zoom, onCut }: { link: FlowLink; from: Point; to: Point; zoom: number; onCut(link: FlowLink): void }) {
  const { x, y } = along(linkCurve(from, to), 0.5)
  return (
    <div className="flow-cut" key={linkId(link)} style={{ transform: `translate(${x}px, ${y}px) scale(${1 / zoom})` }}>
      <Round kind="floating" icon="remove" label={t('Remove the link')} onPointerDown={(event) => event.stopPropagation()} onPress={() => onCut(link)} />
    </div>
  )
}
