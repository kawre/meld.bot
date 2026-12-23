import type { AgentId } from './agents'

/** Grupa agentów. Innych grup nie zawiera, więc jest tylko jeden poziom. */
export type Group = { id: string; name: string; agents: AgentId[]; collapsed?: boolean }
/** Układ panelu: każdy agent, także szef, jest dokładnie w jednej sekcji. */
export type Layout = { pinned: AgentId[]; main: AgentId[]; groups: Group[] }
/** `pinned`, `main` albo identyfikator grupy. */
export type Place = string

/** Sekcje od góry panelu. Przypięci, zespół i grupy różnią się tylko tym, że grupa ma nazwę i da się ją zwinąć. */
export type Section = { id: Place; agents: AgentId[]; group?: Group }
export const sectionsOf = ({ pinned, main, groups }: Layout): Section[] => [
  { id: 'pinned', agents: pinned },
  { id: 'main', agents: main },
  ...groups.map((group) => ({ id: group.id, agents: group.agents, group })),
]

export const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 32)

/**
 * Dopasowuje zapisany układ do obecnego zespołu: usunięci agenci znikają, a nowi trafiają na koniec głównej listy.
 * Szef, którego nie ma w zapisie, jest przypięty jako pierwszy.
 * Zapis pochodzi z urządzenia i może być uszkodzony, więc z każdej jego części bierzemy tylko to, co ma sens.
 */
export function arrange(saved: unknown, team: AgentId[], lead?: AgentId): Layout {
  const { pinned, main, groups } = (saved ?? {}) as Record<string, unknown>
  const free = new Set<unknown>(team)
  const take = (list: unknown): AgentId[] => (Array.isArray(list) ? list.filter((id) => free.delete(id)) : [])
  const first = take(pinned)
  const places = new Set<unknown>(['pinned', 'main'])
  const kept = (Array.isArray(groups) ? groups : []).flatMap((group): Group[] => {
    const { id, name, agents, collapsed } = (group ?? {}) as Record<string, unknown>
    if (typeof id !== 'string' || typeof name !== 'string' || !id || !cleanName(name) || places.has(id)) return []
    places.add(id)
    return [{ id, name: cleanName(name), agents: take(agents), collapsed: collapsed === true }]
  })
  const own = take(main)
  const boss = take([lead])
  return { pinned: [...boss, ...first], main: [...own, ...(free as Set<AgentId>)], groups: kept }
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
    main: edit(layout.main, 'main'),
    groups: layout.groups.map((group) => ({ ...group, agents: edit(group.agents, group.id) })),
  }
}

/** Przypina agenta na końcu przypiętych, a odpiętego stawia na początku zespołu. */
export const togglePin = (layout: Layout, agent: AgentId): Layout =>
  layout.pinned.includes(agent) ? move(layout, agent, 'main', layout.main[0]) : move(layout, agent, 'pinned')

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
  const ids = layout.groups.map((group) => group.id)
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

/** Agenci z usuniętej grupy wracają na główną listę. */
export const removeGroup = (layout: Layout, id: string): Layout => ({
  ...layout,
  main: [...layout.main, ...(layout.groups.find((group) => group.id === id)?.agents ?? [])],
  groups: layout.groups.filter((group) => group.id !== id),
})
