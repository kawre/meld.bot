import { type Group, type Layout, LOOSE, move, moveGroup } from '../../../src/lib/layout.ts'
import { cellAt, gridHeight, gridOf, TILE } from './grid.ts'

/** The agent list: pinned ones in a grid of tiles, the rest laid out as rows, one below another. */
export type Line = { key: string } & (
  /** Pinned, always at the top of the list. */
  | { kind: 'pinned'; id: string }
  /** The new group button. */
  | { kind: 'add' }
  | { kind: 'agent'; id: string; place: string }
  | { kind: 'group'; group: Group }
  /** An empty group or an empty pinned section. */
  | { kind: 'hole'; place: string }
)

/** What is under the finger. */
export type Held = { kind: 'agent' | 'group'; id: string }

export const keyOf = ({ kind, id }: Held) => `${kind}:${id}`

const holeOf = (place: string): Line => ({ key: `hole:${place}`, kind: 'hole', place })

const isNest = (line?: Line) => line?.kind === 'hole' && line.place === 'pinned'
export const isPin = (line: Line) => line.kind === 'pinned' || isNest(line)
export const tilesIn = (lines: Line[]) => lines.filter(({ kind }) => kind === 'pinned').length

/** The empty default group and the empty pinned section show only while editing, and a group can then be added at the end. */
export function linesOf({ pinned, groups }: Layout, editing: boolean): Line[] {
  const crew = ({ id: place, agents }: Group): Line[] => agents.map((id) => ({ key: keyOf({ kind: 'agent', id }), kind: 'agent', id, place }))
  const seen = groups.filter(({ id, agents }) => editing || id !== LOOSE || agents.length > 0)
  return [
    ...pinned.map((id): Line => ({ key: keyOf({ kind: 'agent', id }), kind: 'pinned', id })),
    ...(editing && pinned.length === 0 ? [holeOf('pinned')] : []),
    // A single group needs no header.
    ...(groups.length > 1 ? seen.flatMap((group): Line[] => [
      { key: keyOf({ kind: 'group', id: group.id }), kind: 'group', group },
      ...(group.collapsed ? [] : group.agents.length > 0 ? crew(group) : [holeOf(group.id)]),
    ]) : crew(groups[0])),
    ...(editing ? [{ key: 'add', kind: 'add' } as const] : []),
  ]
}

/**
 * The list without the lifted item. The last agent leaves an empty group behind, and while a group is moved
 * only the names of the others remain, so a long group need not be passed agent by agent.
 * This keeps the list the same before and after the drop, so nothing jumps.
 */
export function restOf(lines: Line[], { kind, id }: Held) {
  if (kind === 'agent') {
    return lines.flatMap((line): Line[] => {
      if (line.kind === 'pinned' && line.id === id) return tilesIn(lines) === 1 ? [holeOf('pinned')] : []
      if (line.kind !== 'agent' || line.id !== id) return [line]
      const named = lines.some((one) => one.kind === 'group' && one.group.id === line.place)
      const alone = named && !lines.some((one) => one.kind === 'agent' && one.place === line.place && one.id !== id)
      return alone ? [holeOf(line.place)] : []
    })
  }
  return lines.filter((line) => (line.kind === 'group' ? line.group.id !== id : isPin(line) || line.kind === 'add'))
}

export type Spot = { index: number; pinned: boolean }

/** The list with the lifted item where it will land. An agent takes the place of the empty group text. */
export function withHeld(rest: Line[], spot: Spot, held: Line): Line[] {
  const at = Math.min(spot.index, rest.length)
  if (held.kind !== 'agent' && held.kind !== 'pinned') return [...rest.slice(0, at), held, ...rest.slice(at)]
  const { key, id } = held
  const line: Line = spot.pinned ? { key, kind: 'pinned', id } : { key, kind: 'agent', id, place: placeAt(rest, spot, { kind: 'agent', id }).place }
  return [...rest.slice(0, at), line, ...rest.slice(rest[at]?.kind === 'hole' ? at + 1 : at)]
}

export type Sizes = {
  width: number
  scale: number
  tile: number
  row: number
  kept: number
  heightOf(line: Line): number
}

const sum = (lines: Line[], { heightOf }: Sizes) => lines.reduce((all, line) => all + heightOf(line), 0)
const gridIn = (count: number, { width, scale }: Sizes) => gridOf(count, width, scale)

export function pinsHeight(lines: Line[], sizes: Sizes) {
  const count = tilesIn(lines)
  return Math.max(sizes.kept, count > 0 ? gridHeight(count, gridIn(count, sizes), sizes.tile) : sum(lines.filter(isNest), sizes))
}

export function topAt(lines: Line[], index: number, sizes: Sizes) {
  const count = tilesIn(lines)
  if (index < count) return cellAt(gridIn(count, sizes), index, sizes.tile).y
  const pins = lines.filter(isPin).length
  return index < pins ? 0 : pinsHeight(lines, sizes) + sum(lines.slice(pins, index), sizes)
}

export function lineAt(lines: Line[], x: number, y: number, sizes: Sizes): Line | undefined {
  let bottom = pinsHeight(lines, sizes)
  if (y >= bottom) return lines.find((line) => !isPin(line) && y < (bottom += sizes.heightOf(line)))
  const count = tilesIn(lines)
  const { columns, cell, left } = gridIn(count, sizes)
  const column = Math.floor((x - left) / (cell + TILE.gap))
  const at = Math.floor((y - TILE.above) / (sizes.tile + TILE.gap)) * columns + column
  return column >= 0 && column < columns && at >= 0 && at < count ? lines[at] : undefined
}

/** From the group's name to its last row. */
export function groupSpan(lines: Line[], id: string, sizes: Sizes) {
  const at = lines.findIndex((line) => line.kind === 'group' && line.group.id === id)
  if (at < 0) return null
  const next = lines.findIndex(({ kind }, index) => index > at && (kind === 'group' || kind === 'add'))
  return { top: topAt(lines, at, sizes), height: sum(lines.slice(at, next < 0 ? undefined : next), sizes) }
}

/** A drop spot: before which list row or tile, at what height and, among tiles, how far from the left. */
export type Slot = Spot & { top: number; x?: number }

function pinSlots(rest: Line[], sizes: Sizes): Slot[] {
  const { width, tile, row, kept } = sizes
  const count = tilesIn(rest)
  const rise = (tile - row) / 2
  const at = (index: number, top: number, x: number): Slot => ({ index, pinned: true, top, x })
  if (kept > 0) {
    const grid = gridIn(count + 1, sizes)
    return Array.from({ length: count + 1 }, (_, index) => {
      const { x, y } = cellAt(grid, index, tile)
      return at(index, y + rise, x)
    })
  }
  if (count === 0) return rest.filter(isNest).map((line) => at(0, (sizes.heightOf(line) - row) / 2, width / 2))
  const grid = gridIn(count, sizes)
  return Array.from({ length: count }, (_, index) => {
    const { x, y } = cellAt(grid, index, tile)
    const last = index === count - 1 || index % grid.columns === grid.columns - 1
    return [at(index, y + rise, x - grid.cell / 2), ...(last ? [at(index + 1, y + rise, x + grid.cell / 2)] : [])]
  }).flat()
}

/** `pad` is the space above the list. */
export function slotsOf(rest: Line[], held: Held, sizes: Sizes, pad = 0): Slot[] {
  const end = rest.findIndex(({ kind }) => kind === 'add')
  // Pinned agents are always at the top, with the first group's name right below them.
  const under = rest.filter(isPin).length
  const first = under + (rest[under]?.kind === 'group' ? 1 : 0)
  const slots = held.kind === 'agent' ? pinSlots(rest, sizes) : []
  rest.forEach((line, index) => {
    const above = rest[index - 1]
    const fits = held.kind === 'group'
      ? line.kind === 'group' || index === end
      // An empty group has one spot, right below its name.
      : index >= first && index <= end && (above?.kind !== 'hole' || isNest(above))
    if (fits) slots.push({ index, pinned: false, top: pad + topAt(rest, index, sizes) })
  })
  return slots
}

/** The nearest spot. It depends only on the card's position, so the list does not jump back and forth. */
export function nearest(slots: Slot[], top: number, x = 0) {
  'worklet'
  let best = slots[0]
  for (const slot of slots) {
    const closer = Math.abs(best.top - top) - Math.abs(slot.top - top)
    const beside = slot.x !== undefined && best.x !== undefined && slot.top === best.top
    if (beside ? Math.abs(slot.x! - x) < Math.abs(best.x! - x) : closer > 0) best = slot
  }
  return best
}

export function landingOf(rest: Line[], spot: Spot, held: Line, sizes: Sizes) {
  const lines = withHeld(rest, spot, held)
  const index = Math.min(spot.index, rest.length)
  const top = topAt(lines, index, sizes)
  if (!spot.pinned) return { top, x: sizes.width / 2 }
  return { top: top + (sizes.tile - sizes.row) / 2, x: cellAt(gridIn(tilesIn(lines), sizes), index, sizes.tile).x }
}

/** The place in the layout before row or tile `index`. */
export function placeAt(rest: Line[], { index, pinned }: Spot, { kind }: Held): { place: string; before?: string } {
  const next = rest[index]
  if (kind === 'group') return { place: '', before: next?.kind === 'group' ? next.group.id : undefined }
  if (pinned) return { place: 'pinned', before: next?.kind === 'pinned' ? next.id : undefined }
  const above = rest[index - 1]
  const place = above?.kind === 'group' ? above.group.id : above?.kind === 'agent' || (above?.kind === 'hole' && !isNest(above)) ? above.place : LOOSE
  return { place, before: next?.kind === 'agent' && next.place === place ? next.id : undefined }
}

export const drop = (layout: Layout, { kind, id }: Held, { place, before }: ReturnType<typeof placeAt>) =>
  kind === 'group' ? moveGroup(layout, id, before) : move(layout, id, place, before)
