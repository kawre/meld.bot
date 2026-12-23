import { type Group, type Layout, LOOSE, move, moveGroup } from '../../../src/lib/layout.ts'

/** The agent list laid out as rows, one below another. */
export type Line = { key: string } & (
  /** Pinned, always at the top of the list. */
  | { kind: 'pinned'; id: string }
  /** The new group button. */
  | { kind: 'add' }
  | { kind: 'agent'; id: string; place: string }
  | { kind: 'group'; group: Group }
  /** An empty group. */
  | { kind: 'hole'; place: string }
)

/** What is under the finger. */
export type Held = { kind: 'agent' | 'group'; id: string }

export const keyOf = ({ kind, id }: Held) => `${kind}:${id}`

const holeOf = (place: string): Line => ({ key: `hole:${place}`, kind: 'hole', place })

/** The empty default group shows only while editing, and a group can then be added at the end. */
export function linesOf({ pinned, groups }: Layout, editing: boolean): Line[] {
  const crew = ({ id: place, agents }: Group): Line[] => agents.map((id) => ({ key: keyOf({ kind: 'agent', id }), kind: 'agent', id, place }))
  const seen = groups.filter(({ id, agents }) => editing || id !== LOOSE || agents.length > 0)
  return [
    ...pinned.map((id): Line => ({ key: keyOf({ kind: 'agent', id }), kind: 'pinned', id })),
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
      if (line.kind !== 'agent' || line.id !== id) return [line]
      const named = lines.some((one) => one.kind === 'group' && one.group.id === line.place)
      const alone = named && !lines.some((one) => one.kind === 'agent' && one.place === line.place && one.id !== id)
      return alone ? [holeOf(line.place)] : []
    })
  }
  return lines.filter((line) => (line.kind === 'group' ? line.group.id !== id : line.kind !== 'agent' && line.kind !== 'hole'))
}

/** The list with the lifted item where it will land. An agent takes the place of the empty group text. */
export function withHeld(rest: Line[], index: number, held: Line): Line[] {
  const at = Math.min(index, rest.length)
  return rest.toSpliced(at, held.kind === 'agent' && rest[at]?.kind === 'hole' ? 1 : 0, held)
}

/** From the group's name to its last row. */
export function groupSpan(lines: Line[], id: string, heightOf: (line: Line) => number) {
  const at = lines.findIndex((line) => line.kind === 'group' && line.group.id === id)
  if (at < 0) return null
  const next = lines.findIndex(({ kind }, index) => index > at && (kind === 'group' || kind === 'add'))
  const sum = (some: Line[]) => some.reduce((all, line) => all + heightOf(line), 0)
  return { top: sum(lines.slice(0, at)), height: sum(lines.slice(at, next < 0 ? undefined : next)) }
}

/** A drop spot: before which list row and at what height. */
export type Slot = { index: number; top: number }

/** `pad` is the space above the list. */
export function slotsOf(rest: Line[], held: Held, heightOf: (line: Line) => number, pad = 0): Slot[] {
  const end = rest.findIndex(({ kind }) => kind === 'add')
  // Pinned agents are always at the top, with the first group's name right below them.
  const under = rest.filter(({ kind }) => kind === 'pinned').length
  const first = under + (rest[under]?.kind === 'group' ? 1 : 0)
  const slots: Slot[] = []
  let top = pad
  rest.forEach((line, index) => {
    const fits = held.kind === 'group'
      ? line.kind === 'group' || index === end
      // An empty group has one spot, right below its name.
      : index >= first && index <= end && rest[index - 1]?.kind !== 'hole'
    if (fits) slots.push({ index, top })
    top += heightOf(line)
  })
  return slots
}

/** The nearest spot. It depends only on the card's position, so the list does not jump back and forth. */
export function nearest(slots: Slot[], top: number) {
  'worklet'
  let best = slots[0]
  for (const slot of slots) if (Math.abs(slot.top - top) < Math.abs(best.top - top)) best = slot
  return best
}

/** The place in the layout before row `index`. */
export function placeAt(rest: Line[], index: number, { kind }: Held): { place: string; before?: string } {
  const next = rest[index]
  if (kind === 'group') return { place: '', before: next?.kind === 'group' ? next.group.id : undefined }
  const above = rest[index - 1]
  const place = above?.kind === 'group' ? above.group.id : above?.kind === 'agent' || above?.kind === 'hole' ? above.place : LOOSE
  return { place, before: next?.kind === 'agent' && next.place === place ? next.id : undefined }
}

export const drop = (layout: Layout, { kind, id }: Held, { place, before }: ReturnType<typeof placeAt>) =>
  kind === 'group' ? moveGroup(layout, id, before) : move(layout, id, place, before)
