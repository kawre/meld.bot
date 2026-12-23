import { type Group, type Layout, move, moveGroup } from '../../../src/lib/layout.ts'

/** Lista agentów rozłożona na wiersze, jeden pod drugim. */
export type Line = { key: string } & (
  /** Przypięty, zawsze na górze listy. */
  | { kind: 'pinned'; id: string }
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

const holeOf = (place: string): Line => ({ key: `hole:${place}`, kind: 'hole', place })

/** Podczas edycji zespół ma nagłówek także wtedy, gdy wszyscy są w grupach, a na końcu można dodać grupę. */
export function linesOf({ pinned, main, groups }: Layout, editing: boolean): Line[] {
  const crew = (ids: string[], place: string): Line[] => ids.map((id) => ({ key: keyOf({ kind: 'agent', id }), kind: 'agent', id, place }))
  return [
    ...pinned.map((id): Line => ({ key: keyOf({ kind: 'agent', id }), kind: 'pinned', id })),
    // Bez grup cała lista jest jedna, więc nie potrzebuje nagłówka.
    ...(groups.length > 0 && (editing || main.length > 0) ? [{ key: 'title', kind: 'title' } as const] : []),
    ...crew(main, 'main'),
    ...groups.flatMap((group): Line[] => [
      { key: keyOf({ kind: 'group', id: group.id }), kind: 'group', group },
      ...(group.collapsed ? [] : group.agents.length > 0 ? crew(group.agents, group.id) : [holeOf(group.id)]),
    ]),
    ...(editing ? [{ key: 'add', kind: 'add' } as const] : []),
  ]
}

/**
 * Lista bez podniesionego elementu. Po ostatnim agencie zostaje pusta grupa, a gdy przesuwa się grupę,
 * z pozostałych są same nazwy, więc długiej grupy nie trzeba omijać agent po agencie.
 * Dzięki temu lista jest taka sama przed upuszczeniem i po nim, więc nic nie przeskakuje.
 */
export function restOf(lines: Line[], { kind, id }: Held) {
  if (kind === 'agent') {
    return lines.flatMap((line): Line[] => {
      if (line.kind !== 'agent' || line.id !== id) return [line]
      const alone = line.place !== 'main' && !lines.some((one) => one.kind === 'agent' && one.place === line.place && one.id !== id)
      return alone ? [holeOf(line.place)] : []
    })
  }
  return lines.filter((line) => (line.kind === 'group' ? line.group.id !== id : line.kind === 'agent' ? line.place === 'main' : line.kind !== 'hole'))
}

/** Lista z podniesionym elementem tam, gdzie wyląduje. Agent zajmuje miejsce napisu o pustej grupie. */
export function withHeld(rest: Line[], index: number, held: Line): Line[] {
  const at = Math.min(index, rest.length)
  return rest.toSpliced(at, held.kind === 'agent' && rest[at]?.kind === 'hole' ? 1 : 0, held)
}

/** Od nazwy grupy do jej ostatniego wiersza. */
export function groupSpan(lines: Line[], id: string, heightOf: (line: Line) => number) {
  const at = lines.findIndex((line) => line.kind === 'group' && line.group.id === id)
  if (at < 0) return null
  const next = lines.findIndex(({ kind }, index) => index > at && (kind === 'group' || kind === 'add'))
  const sum = (some: Line[]) => some.reduce((all, line) => all + heightOf(line), 0)
  return { top: sum(lines.slice(0, at)), height: sum(lines.slice(at, next < 0 ? undefined : next)) }
}

/** Miejsce do upuszczenia: przed którym wierszem listy i na jakiej wysokości. */
export type Slot = { index: number; top: number }

/** `pad` to odstęp nad listą. */
export function slotsOf(rest: Line[], held: Held, heightOf: (line: Line) => number, pad = 0): Slot[] {
  const end = rest.findIndex(({ kind }) => kind === 'add')
  // Przypięci są zawsze na górze, a nagłówek zespołu zaraz pod nimi.
  const first = rest.findIndex(({ kind }) => kind === 'title') + 1 || rest.filter(({ kind }) => kind === 'pinned').length
  const slots: Slot[] = []
  let top = pad
  rest.forEach((line, index) => {
    const fits = held.kind === 'group'
      ? line.kind === 'group' || index === end
      // W pustej grupie jest jedno miejsce, zaraz pod jej nazwą.
      : index >= first && index <= end && rest[index - 1]?.kind !== 'hole'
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
