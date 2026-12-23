import type { AgentId } from './agents'

/** Grupa agentów. Innych grup nie zawiera, więc jest tylko jeden poziom. */
export type Group = { id: string; name: string; agents: AgentId[]; collapsed?: boolean }
/** Układ panelu: każdy agent, także szef, jest przypięty albo w jednej z grup. */
export type Layout = { pinned: AgentId[]; groups: Group[] }
/** Domyślna grupa. Jest zawsze i działa jak inne, tylko nie da się jej usunąć ani nazwać po swojemu. */
export const LOOSE = 'main'
const LOOSE_NAME = 'Bez grupy'
/** `pinned` albo identyfikator grupy. */
export type Place = string

/** Sekcje od góry panelu. Grupa ma nazwę i da się ją zwinąć, chyba że jest jedyna: wtedy nazwa niczego nie mówi. */
export type Section = { id: Place; agents: AgentId[]; group?: Group }
export const sectionsOf = ({ pinned, groups }: Layout): Section[] => [
  { id: 'pinned', agents: pinned },
  ...groups.map((group) => ({ id: group.id, agents: group.agents, group: groups.length > 1 ? group : undefined })),
]

export const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 32)

/**
 * Dopasowuje zapisany układ do obecnego zespołu: usunięci agenci znikają, a nowi trafiają na koniec domyślnej grupy.
 * Szef, którego nie ma w zapisie, jest przypięty jako pierwszy.
 * Zapis pochodzi z urządzenia i może być uszkodzony, więc z każdej jego części bierzemy tylko to, co ma sens.
 */
export function arrange(saved: unknown, team: AgentId[], lead?: AgentId): Layout {
  const { pinned, main, groups } = (saved ?? {}) as Record<string, unknown>
  const free = new Set<unknown>(team)
  const take = (list: unknown): AgentId[] => (Array.isArray(list) ? list.filter((id) => free.delete(id)) : [])
  const first = take(pinned)
  const places = new Set<unknown>(['pinned'])
  const kept = (Array.isArray(groups) ? groups : []).flatMap((group): Group[] => {
    const { id, name, agents, collapsed } = (group ?? {}) as Record<string, unknown>
    const title = id === LOOSE ? LOOSE_NAME : typeof name === 'string' && cleanName(name)
    if (typeof id !== 'string' || !id || !title || places.has(id)) return []
    places.add(id)
    return [{ id, name: title, agents: take(agents), collapsed: collapsed === true }]
  })
  // Starszy zapis trzymał agentów bez grupy osobno, nad grupami.
  const own = take(main)
  const boss = take([lead])
  const all = places.has(LOOSE) ? kept : [{ id: LOOSE, name: LOOSE_NAME, agents: [], collapsed: false }, ...kept]
  return {
    pinned: [...boss, ...first],
    groups: all.map((group) => ({
      ...group,
      agents: group.id === LOOSE ? [...group.agents, ...own, ...(free as Set<AgentId>)] : group.agents,
      // Jedynej grupy nie da się rozwinąć, bo nie ma nagłówka.
      collapsed: group.collapsed && all.length > 1,
    })),
  }
}

/** Pusta domyślna grupa staje na końcu. Gdy pojawia się podczas przeciągania, nie odsuwa wtedy reszty listy spod kursora. */
export function looseLast(layout: Layout): Layout {
  const at = layout.groups.findIndex(({ id, agents }) => id === LOOSE && agents.length === 0)
  return at < 0 || at === layout.groups.length - 1 ? layout : moveGroup(layout, LOOSE)
}

const agentsIn = (layout: Layout, place: Place) => sectionsOf(layout).find(({ id }) => id === place)?.agents

export const placeOf = (layout: Layout, agent: AgentId): Place | undefined =>
  sectionsOf(layout).find(({ agents }) => agents.includes(agent))?.id

/** Wstawia przed wskazany element, a bez niego na koniec. */
function insert<T>(list: T[], item: T, before: T | undefined) {
  const at = before === undefined ? -1 : list.indexOf(before)
  return at < 0 ? [...list, item] : list.toSpliced(at, 0, item)
}

/** Przenosi agenta w podane miejsce, przed agenta `before` albo na koniec. */
export function move(layout: Layout, agent: AgentId, place: Place, before?: AgentId): Layout {
  if (agent === before || !placeOf(layout, agent) || !agentsIn(layout, place)) return layout
  const edit = (agents: AgentId[], here: Place) => {
    const rest = agents.filter((id) => id !== agent)
    return here === place ? insert(rest, agent, before) : rest
  }
  return {
    pinned: edit(layout.pinned, 'pinned'),
    groups: layout.groups.map((group) => ({ ...group, agents: edit(group.agents, group.id) })),
  }
}

/** Przypina agenta na końcu przypiętych, a odpiętego stawia na początku domyślnej grupy. */
export const togglePin = (layout: Layout, agent: AgentId): Layout =>
  layout.pinned.includes(agent) ? move(layout, agent, LOOSE, agentsIn(layout, LOOSE)?.[0]) : move(layout, agent, 'pinned')

export function moveGroup(layout: Layout, id: string, before?: string): Layout {
  const group = layout.groups.find((one) => one.id === id)
  if (!group || id === before) return layout
  const rest = layout.groups.filter((one) => one !== group)
  return { ...layout, groups: insert(rest, group, rest.find((one) => one.id === before)) }
}

/** Element, przed którym trzeba stanąć, żeby przesunąć się o jedno miejsce; `null`, gdy dalej się nie da. */
function next<T>(list: T[], item: T, step: 1 | -1) {
  const at = list.indexOf(item) + step
  return at < 0 || at >= list.length ? null : list[step > 0 ? at + 1 : at]
}

/** O jedno miejsce wyżej albo niżej. Na skraju oddaje ten sam układ. */
export function shift(layout: Layout, agent: AgentId, step: 1 | -1): Layout {
  const place = placeOf(layout, agent)
  const before = place && next(agentsIn(layout, place)!, agent, step)
  return place && before !== null ? move(layout, agent, place, before) : layout
}

export function shiftGroup(layout: Layout, id: string, step: 1 | -1): Layout {
  // Pustej domyślnej grupy nie widać, więc nie liczy się jako miejsce.
  const ids = layout.groups.filter((group) => group.id !== LOOSE || group.agents.length > 0).map((group) => group.id)
  const before = ids.includes(id) ? next(ids, id, step) : null
  return before === null ? layout : moveGroup(layout, id, before)
}

/** Nowa grupa, od razu z agentem, jeśli go podano. */
export function addGroup(layout: Layout, id: string, name: string, agent?: AgentId): Layout {
  const added = { ...layout, groups: [...layout.groups, { id, name: cleanName(name), agents: [] }] }
  return agent ? move(added, agent, id) : added
}

export const editGroup = (layout: Layout, id: string, change: Partial<Pick<Group, 'name' | 'collapsed'>>): Layout => ({
  ...layout,
  groups: layout.groups.map((group) => (group.id === id ? { ...group, ...change } : group)),
})

/** Agenci z usuniętej grupy trafiają na koniec domyślnej, a jej samej nie da się usunąć. */
export function removeGroup(layout: Layout, id: string): Layout {
  const gone = layout.groups.find((group) => group.id === id)
  if (!gone || id === LOOSE) return layout
  const groups = layout.groups.filter((group) => group !== gone)
  return { ...layout, groups: groups.map((group) => (group.id === LOOSE ? { ...group, agents: [...group.agents, ...gone.agents] } : group)) }
}
