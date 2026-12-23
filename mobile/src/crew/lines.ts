import { type Group, type Layout, LOOSE, move, moveGroup } from '../../../src/lib/layout.ts'

/** Lista agentów rozłożona na wiersze, jeden pod drugim. */
export type Line = { key: string } & (
  /** Przypięty, zawsze na górze listy. */
  | { kind: 'pinned'; id: string }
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

/** Pustą domyślną grupę widać tylko podczas edycji, a na końcu można wtedy dodać grupę. */
export function linesOf({ pinned, groups }: Layout, editing: boolean): Line[] {
  const crew = ({ id: place, agents }: Group): Line[] => agents.map((id) => ({ key: keyOf({ kind: 'agent', id }), kind: 'agent', id, place }))
  const seen = groups.filter(({ id, agents }) => editing || id !== LOOSE || agents.length > 0)
  return [
    ...pinned.map((id): Line => ({ key: keyOf({ kind: 'agent', id }), kind: 'pinned', id })),
    // Gdy grupa jest jedna, nie potrzebuje nagłówka.
    ...(groups.length > 1 ? seen.flatMap((group): Line[] => [
      { key: keyOf({ kind: 'group', id: group.id }), kind: 'group', group },
      ...(group.collapsed ? [] : group.agents.length > 0 ? crew(group) : [holeOf(group.id)]),
    ]) : crew(groups[0])),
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
      const named = lines.some((one) => one.kind === 'group' && one.group.id === line.place)
      const alone = named && !lines.some((one) => one.kind === 'agent' && one.place === line.place && one.id !== id)
      return alone ? [holeOf(line.place)] : []
    })
  }
  return lines.filter((line) => (line.kind === 'group' ? line.group.id !== id : line.kind !== 'agent' && line.kind !== 'hole'))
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
  // Przypięci są zawsze na górze, a zaraz pod nimi nazwa pierwszej grupy.
  const under = rest.filter(({ kind }) => kind === 'pinned').length
  const first = under + (rest[under]?.kind === 'group' ? 1 : 0)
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
  if (kind === 'group') return { place: '', before: next?.kind === 'group' ? next.group.id : undefined }
  const above = rest[index - 1]
  const place = above?.kind === 'group' ? above.group.id : above?.kind === 'agent' || above?.kind === 'hole' ? above.place : LOOSE
  return { place, before: next?.kind === 'agent' && next.place === place ? next.id : undefined }
}

export const drop = (layout: Layout, { kind, id }: Held, { place, before }: ReturnType<typeof placeAt>) =>
  kind === 'group' ? moveGroup(layout, id, before) : move(layout, id, place, before)
