import type { ContextTurn } from './context'

export const ZOOM_TURNS = 13

export type PlotRange = { start: number; end: number }

export function zoomRange(index: number, count: number, last = index): PlotRange {
  const length = Math.min(count, Math.max(ZOOM_TURNS, last - index + 5))
  const centered = Math.floor((index + last + 1 - length) / 2)
  const start = Math.max(0, Math.min(count - length, centered))
  return { start, end: start + length }
}

export function contextPlot(turns: ContextTurn[], width: number, limit: number, fit: boolean, range: PlotRange | null) {
  const visible = range ? turns.slice(range.start, range.end) : turns
  let min = visible[0].used
  let max = min
  for (const turn of visible) {
    min = Math.min(min, turn.used)
    max = Math.max(max, turn.used)
  }
  const zoomed = range !== null
  const canFit = !zoomed && max > 0 && max < limit * 0.72
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, (max - (zoomed ? min : 0)) / 4)))
  const bottom = zoomed ? Math.max(0, Math.floor(min / unit) * unit - unit) : 0
  const ceiling = zoomed || (canFit && fit)
    ? bottom + Math.max(1, Math.ceil((max - bottom) / (4 * unit))) * 4 * unit
    : Math.max(limit, max)

  const precise = zoomed && ceiling - bottom < (ceiling >= 1_000_000 ? 40000 : 4000)
  const last = visible.length - 1
  const digits = String(visible[last].index).length
  const left = precise ? 66 : 46
  const right = Math.max(left + 1, width - Math.max(16, 4 * digits))
  const x = (index: number) => left + index / last * (right - left)
  const y = (value: number) => 138 - (value - bottom) / (ceiling - bottom) * 124
  const points = visible.map((turn, i) => ({ x: x(i), y: y(turn.used), turn }))
  const spacing = Math.max(32, 10 * digits)
  const target = Math.max(1, last * Math.max(50, spacing) / (right - left))
  const magnitude = 10 ** Math.floor(Math.log10(target))
  const stride = [1, 2, 2.5, 3, 5, 10].map(n => n * magnitude).find(n => Number.isInteger(n) && n >= target) ?? last
  const ticks = points.filter(({ x, turn }, i) => i === 0 || i === last || (
    turn.index % stride === 0 && x - left >= spacing && right - x >= spacing
  ))
  const levels = Array.from({ length: 5 }, (_, i) => {
    const value = bottom + i * (ceiling - bottom) / 4
    return { value, y: y(value) }
  })

  const segments: { estimated: boolean; path: string }[] = []
  const markers: { x: number; y: number; turn: ContextTurn; count: number; lastIndex: number }[] = []
  for (const [i, point] of points.entries()) {
    if (i > 0) {
      const from = points[i - 1]
      const estimated = from.turn.estimated || point.turn.estimated
      if (segments.at(-1)?.estimated !== estimated) segments.push({ estimated, path: `M${from.x} ${from.y}` })
      segments[segments.length - 1].path += ` L${point.x} ${point.y}`
    }
    if (!point.turn.compactionKind && !point.turn.modelChanged) continue
    const near = visible.length > ZOOM_TURNS && markers.findLast(marker =>
      point.x - marker.x < 18 && Math.abs(marker.y - point.y) < 18
    )
    if (near) {
      near.count++
      near.lastIndex = point.turn.index
    } else {
      markers.push({ ...point, count: 1, lastIndex: point.turn.index })
    }
  }

  return {
    left, right, points, ticks, levels, segments, markers, canFit, precise,
    limitY: limit < ceiling && limit >= bottom ? y(limit) : null,
    summaries: visible.filter(turn => turn.compactionKind === 'summary').length,
    drops: visible.filter(turn => turn.compactionKind === 'drop').length,
    hasChange: visible.some(turn => turn.modelChanged),
    estimated: visible.some(turn => turn.estimated),
  }
}
