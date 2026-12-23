import { type Group, type Layout, move, moveGroup } from '../../../src/lib/layout.ts'

/** Lista agentów rozłożona na wiersze, jeden pod drugim. */
export type Line = { key: string } & (
  | { kind: 'lead' }
  | { kind: 'title' }
  /** Przycisk nowej grupy. */
  | { kind: 'add' }
  | { kind: 'agent'; id: string; place: string }
  | { kind: 'group'; group: Group }
  /** Pusta grupa. */
  | { kind: 'hole'; place: string }
)

/** Co jest pod palcem. */
export type Held = { kind: 'agent' | 'group'; id: string }

export const keyOf = ({ kind, id }: Held) => `${kind}:${id}`

/** Podczas edycji zespół ma nagłówek także wtedy, gdy wszyscy są w grupach, a na końcu można dodać grupę. */
export function linesOf({ main, groups }: Layout, editing: boolean): Line[] {
  const crew = (ids: string[], place: string): Line[] => ids.map((id) => ({ key: keyOf({ kind: 'agent', id }), kind: 'agent', id, place }))
  return [
    { key: 'lead', kind: 'lead' },
    // Bez grup cała lista jest jedna, więc nie potrzebuje nagłówka.
    ...(groups.length > 0 && (editing || main.length > 0) ? [{ key: 'title', kind: 'title' } as const] : []),
    ...crew(main, 'main'),
    ...groups.flatMap((group): Line[] => [
      { key: keyOf({ kind: 'group', id: group.id }), kind: 'group', group },
      ...(group.collapsed ? [] : group.agents.length > 0 ? crew(group.agents, group.id) : [{ key: `hole:${group.id}`, kind: 'hole', place: group.id } as const]),
    ]),
    ...(editing ? [{ key: 'add', kind: 'add' } as const] : []),
  ]
}

/** Lista bez podniesionego elementu. Grupa zabiera ze sobą swoich agentów. */
export function restOf(lines: Line[], { kind, id }: Held) {
  if (kind === 'agent') return lines.filter((line) => line.kind !== 'agent' || line.id !== id)
  return lines.filter((line) => (line.kind === 'group' ? line.group.id !== id : (line.kind !== 'agent' && line.kind !== 'hole') || line.place !== id))
}

/** Miejsce do upuszczenia: przed którym wierszem listy i na jakiej wysokości. */
export type Slot = { index: number; top: number }

export function slotsOf(rest: Line[], held: Held, heightOf: (line: Line) => number): Slot[] {
  const end = rest.findIndex(({ kind }) => kind === 'add')
  // Szef jest zawsze pierwszy, a nagłówek zespołu zaraz pod nim.
  const first = rest.findIndex(({ kind }) => kind === 'title') + 1 || 1
  const slots: Slot[] = []
  let top = 0
  rest.forEach((line, index) => {
    const fits = held.kind === 'group'
      ? line.kind === 'group' || index === end
      // W pustej grupie jest jedno miejsce, zaraz pod jej nazwą.
      : index >= first && index <= end && rest[index - 1].kind !== 'hole'
    if (fits) slots.push({ index, top })
    top += heightOf(line)
  })
  return slots
}

/** Najbliższe miejsce. Zależy tylko od położenia karty, więc lista nie skacze tam i z powrotem. */
export function nearest(slots: Slot[], top: number) {
  'worklet'
  let best = slots[0]
  for (const slot of slots) if (Math.abs(slot.top - top) < Math.abs(best.top - top)) best = slot
  return best
}

/** Miejsce w układzie przed wierszem `index`. */
export function placeAt(rest: Line[], index: number, { kind }: Held): { place: string; before?: string } {
  const next = rest[index]
  if (kind === 'group') return { place: 'main', before: next?.kind === 'group' ? next.group.id : undefined }
  const above = rest[index - 1]
  const place = above?.kind === 'group' ? above.group.id : above?.kind === 'agent' || above?.kind === 'hole' ? above.place : 'main'
  return { place, before: next?.kind === 'agent' && next.place === place ? next.id : undefined }
}

export const drop = (layout: Layout, { kind, id }: Held, { place, before }: ReturnType<typeof placeAt>) =>
  kind === 'group' ? moveGroup(layout, id, before) : move(layout, id, place, before)
