import { t } from '../i18n/index.ts'
import type { AgentId } from './agents'

/** A group of agents. It contains no other groups, so there is only one level. */
export type Group = { id: string; name: string; agents: AgentId[]; collapsed?: boolean }
/** The panel layout: every agent, the lead included, is pinned or in one of the groups. */
export type Layout = { pinned: AgentId[]; groups: Group[] }
/** The default group. It always exists and works like the others, only it cannot be removed or renamed. */
export const LOOSE = 'main'
const looseName = () => t('No group')
/** `pinned` or a group id. */
export type Place = string

/** Sections from the top of the panel. A group has a name and can be folded, unless it is the only one: then the name says nothing. */
export type Section = { id: Place; agents: AgentId[]; group?: Group }
export const sectionsOf = ({ pinned, groups }: Layout): Section[] => [
  { id: 'pinned', agents: pinned },
  ...groups.map((group) => ({ id: group.id, agents: group.agents, group: groups.length > 1 ? group : undefined })),
]

export const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 32)

/**
 * Fits a saved layout to the current team: removed agents disappear and new ones go to the end of the default group.
 * A lead missing from the record is pinned first.
 * The record comes from a device and may be damaged, so from each part we take only what makes sense.
 */
export function arrange(saved: unknown, team: AgentId[], lead?: AgentId): Layout {
  const { pinned, main, groups } = (saved ?? {}) as Record<string, unknown>
  const free = new Set<unknown>(team)
  const take = (list: unknown): AgentId[] => (Array.isArray(list) ? list.filter((id) => free.delete(id)) : [])
  const first = take(pinned)
  const places = new Set<unknown>(['pinned'])
  const kept = (Array.isArray(groups) ? groups : []).flatMap((group): Group[] => {
    const { id, name, agents, collapsed } = (group ?? {}) as Record<string, unknown>
    const title = id === LOOSE ? looseName() : typeof name === 'string' && cleanName(name)
    if (typeof id !== 'string' || !id || !title || places.has(id)) return []
    places.add(id)
    return [{ id, name: title, agents: take(agents), collapsed: collapsed === true }]
  })
  // An older record kept agents without a group separately, above the groups.
  const own = take(main)
  const boss = take([lead])
  const all = places.has(LOOSE) ? kept : [{ id: LOOSE, name: looseName(), agents: [], collapsed: false }, ...kept]
  return {
    pinned: [...boss, ...first],
    groups: all.map((group) => ({
      ...group,
      agents: group.id === LOOSE ? [...group.agents, ...own, ...(free as Set<AgentId>)] : group.agents,
      // The only group cannot be unfolded, because it has no header.
      collapsed: group.collapsed && all.length > 1,
    })),
  }
}

/** The empty default group goes last. When it appears while dragging, it does not push the rest of the list from under the cursor. */
export function looseLast(layout: Layout): Layout {
  const at = layout.groups.findIndex(({ id, agents }) => id === LOOSE && agents.length === 0)
  return at < 0 || at === layout.groups.length - 1 ? layout : moveGroup(layout, LOOSE)
}

const agentsIn = (layout: Layout, place: Place) => sectionsOf(layout).find(({ id }) => id === place)?.agents

export const placeOf = (layout: Layout, agent: AgentId): Place | undefined =>
  sectionsOf(layout).find(({ agents }) => agents.includes(agent))?.id

/** Inserts before the given item, or at the end without one. */
function insert<T>(list: T[], item: T, before: T | undefined) {
  const at = before === undefined ? -1 : list.indexOf(before)
  return at < 0 ? [...list, item] : list.toSpliced(at, 0, item)
}

/** Moves an agent to the given place, before the agent `before` or to the end. */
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

/** Pins an agent at the end of the pinned ones, and puts an unpinned one at the start of the default group. */
export const togglePin = (layout: Layout, agent: AgentId): Layout =>
  layout.pinned.includes(agent) ? move(layout, agent, LOOSE, agentsIn(layout, LOOSE)?.[0]) : move(layout, agent, 'pinned')

export function moveGroup(layout: Layout, id: string, before?: string): Layout {
  const group = layout.groups.find((one) => one.id === id)
  if (!group || id === before) return layout
  const rest = layout.groups.filter((one) => one !== group)
  return { ...layout, groups: insert(rest, group, rest.find((one) => one.id === before)) }
}

/** The item to stand before in order to move by one place; `null` when it can go no further. */
function next<T>(list: T[], item: T, step: 1 | -1) {
  const at = list.indexOf(item) + step
  return at < 0 || at >= list.length ? null : list[step > 0 ? at + 1 : at]
}

/** One place up or down. At the edge it returns the same layout. */
export function shift(layout: Layout, agent: AgentId, step: 1 | -1): Layout {
  const place = placeOf(layout, agent)
  const before = place && next(agentsIn(layout, place)!, agent, step)
  return place && before !== null ? move(layout, agent, place, before) : layout
}

export function shiftGroup(layout: Layout, id: string, step: 1 | -1): Layout {
  // The empty default group is not visible, so it does not count as a place.
  const ids = layout.groups.filter((group) => group.id !== LOOSE || group.agents.length > 0).map((group) => group.id)
  const before = ids.includes(id) ? next(ids, id, step) : null
  return before === null ? layout : moveGroup(layout, id, before)
}

/** A new group, with an agent right away if given. */
export function addGroup(layout: Layout, id: string, name: string, agent?: AgentId): Layout {
  const added = { ...layout, groups: [...layout.groups, { id, name: cleanName(name), agents: [] }] }
  return agent ? move(added, agent, id) : added
}

export const editGroup = (layout: Layout, id: string, change: Partial<Pick<Group, 'name' | 'collapsed'>>): Layout => ({
  ...layout,
  groups: layout.groups.map((group) => (group.id === id ? { ...group, ...change } : group)),
})

/** Agents from a removed group go to the end of the default one, which itself cannot be removed. */
export function removeGroup(layout: Layout, id: string): Layout {
  const gone = layout.groups.find((group) => group.id === id)
  if (!gone || id === LOOSE) return layout
  const groups = layout.groups.filter((group) => group !== gone)
  return { ...layout, groups: groups.map((group) => (group.id === LOOSE ? { ...group, agents: [...group.agents, ...gone.agents] } : group)) }
}
