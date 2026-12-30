import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contextPlot, zoomRange, ZOOM_TURNS } from '../src/lib/contextPlot.ts'

const turns = Array.from({ length: 1000 }, (_, i) => ({
  index: i + 1,
  used: 30000 + (i % 125) * 1000,
  compactionKind: i && i % 125 === 0 ? 'summary' : null,
  modelChanged: [126, 419, 420, 421, 863].includes(i),
  estimated: i >= 800 && i < 810,
}))

test('a thousand turns keep both ends and separated ticks, with estimates and all events accounted for', () => {
  for (const width of [250, 310, 518]) {
    const plot = contextPlot(turns, width, 200000, true, null)
    assert.equal(plot.points.length, 1000)
    assert.equal(plot.ticks[0].turn.index, 1)
    assert.equal(plot.ticks.at(-1).turn.index, 1000)
    assert.ok(plot.ticks.length > 2)
    for (const [i, tick] of plot.ticks.entries()) {
      if (i) assert.ok(tick.x - plot.ticks[i - 1].x >= 40)
    }
    assert.deepEqual([plot.summaries, plot.drops], [7, 0])
    assert.equal(plot.hasChange, true)
    assert.equal(plot.markers.reduce((sum, marker) => sum + marker.count, 0), 12)
    assert.equal(plot.markers.find(marker => marker.turn.index === 420).count, 3)
    assert.deepEqual(plot.segments.map(segment => segment.estimated), [false, true, false])
  }
})

test('zoom separates nearby events and keeps the selected turn visible at either edge', () => {
  for (const index of [0, 125, 419, 999]) {
    const range = zoomRange(index, turns.length)
    const plot = contextPlot(turns, 250, 200000, true, range)
    assert.equal(plot.points.length, ZOOM_TURNS)
    assert.equal(plot.points[index - range.start].turn, turns[index])
    assert.ok(plot.markers.every(marker => marker.count === 1))
    if (index === 419) assert.deepEqual(plot.markers.map(marker => marker.turn.index), [420, 421, 422])
    if (index === 125) assert.deepEqual(plot.markers.map(marker => marker.turn.index), [126, 127])
  }
})

test('zoom preserves small differences and a flat series without invalid coordinates', () => {
  const flat = turns.map(turn => ({ ...turn, used: 120000 }))
  const plot = contextPlot(flat, 300, 200000, true, zoomRange(0, flat.length))
  assert.equal(plot.precise, true)
  assert.equal(new Set(plot.levels.map(level => level.value)).size, 5)
  assert.ok(plot.points.every(point => point.y >= 14 && point.y <= 138))
  const { limitY } = contextPlot(flat, 300, 100000, false, null)
  assert.ok(limitY > 14 && limitY < 138)
})

test('zooming a group includes events farther apart than the default zoom window', () => {
  const series = turns.map(turn => ({ ...turn, used: 80000, modelChanged: [40, 85].includes(turn.index) }))
  const overview = contextPlot(series, 250, 200000, true, null)
  const group = overview.markers[0]
  assert.equal(group.count, 3)
  const range = zoomRange(group.turn.index - 1, series.length, group.lastIndex - 1)
  const zoomed = contextPlot(series, 250, 200000, true, range)
  assert.deepEqual(zoomed.markers.map(marker => marker.turn.index), [40, 85, 126])
})
