// The order of agents and their groups in the panel, shared by all devices.

/** A group of agents. It contains no other groups, so there is only one level. @typedef {{id: string, name: string, agents: string[], collapsed?: boolean}} Group */
/** The panel layout: every agent, the lead included, is pinned or in one of the groups. @typedef {{pinned: string[], groups: Group[]}} Layout */
/** `pinned` or a group id. @typedef {string} Place */
/** Sections from the top of the panel. A group has a name and can be folded, unless it is the only one: then the name says nothing. @typedef {{id: Place, agents: string[], group?: Group}} Section */

/** The default group. It always exists and works like the others, only it cannot be removed or renamed. */
export const LOOSE = 'main'

/** @type {(layout: Layout) => Section[]} */
export const sectionsOf = ({ pinned, groups }) => [
  { id: 'pinned', agents: pinned },
  ...groups.map((group) => ({ id: group.id, agents: group.agents, group: groups.length > 1 ? group : undefined })),
]

/** @param {string} name */
export const cleanName = (name) => name.replace(/\s+/g, ' ').trim().slice(0, 32)

/**
 * Fits a saved layout to the current team: removed agents disappear and new ones go to the end of the default group.
 * A lead missing from the record is pinned first.
 * The record comes from a device and may be damaged, so from each part we take only what makes sense.
 * @param {any} saved
 * @param {string[]} team
 * @param {string} [lead]
 * @param {string} [looseName] name of the default group, in the language of the device
 * @returns {Layout}
 */
export function arrange(saved, team, lead, looseName = 'No group') {
  const { pinned, main, groups } = saved ?? {}
  const free = new Set(team)
  const take = (list) => (Array.isArray(list) ? list.filter((id) => free.delete(id)) : [])
  const first = take(pinned)
  const places = new Set(['pinned'])
  const kept = (Array.isArray(groups) ? groups : []).flatMap((group) => {
    const { id, name, agents, collapsed } = group ?? {}
    const title = id === LOOSE ? looseName : typeof name === 'string' && cleanName(name)
    if (typeof id !== 'string' || !id || !title || places.has(id)) return []
    places.add(id)
    return [{ id, name: title, agents: take(agents), collapsed: collapsed === true }]
  })
  // An older record kept agents without a group separately, above the groups.
  const own = take(main)
  const boss = take([lead])
  const all = places.has(LOOSE) ? kept : [{ id: LOOSE, name: looseName, agents: [], collapsed: false }, ...kept]
  return {
    pinned: [...boss, ...first],
    groups: all.map((group) => ({
      ...group,
      agents: group.id === LOOSE ? [...group.agents, ...own, ...free] : group.agents,
      // The only group cannot be unfolded, because it has no header.
      collapsed: group.collapsed && all.length > 1,
    })),
  }
}

/**
 * The empty default group goes last. When it appears while dragging, it does not push the rest of the list from under the cursor.
 * @type {(layout: Layout) => Layout}
 */
export function looseLast(layout) {
  const at = layout.groups.findIndex(({ id, agents }) => id === LOOSE && agents.length === 0)
  return at < 0 || at === layout.groups.length - 1 ? layout : moveGroup(layout, LOOSE)
}

const agentsIn = (layout, place) => sectionsOf(layout).find(({ id }) => id === place)?.agents

/** @type {(layout: Layout, agent: string) => Place | undefined} */
export const placeOf = (layout, agent) => sectionsOf(layout).find(({ agents }) => agents.includes(agent))?.id

/** Inserts before the given item, or at the end without one. */
function insert(list, item, before) {
  const at = before === undefined ? -1 : list.indexOf(before)
  return at < 0 ? [...list, item] : [...list.slice(0, at), item, ...list.slice(at)]
}

/**
 * Moves an agent to the given place, before the agent `before` or to the end.
 * @type {(layout: Layout, agent: string, place: Place, before?: string) => Layout}
 */
export function move(layout, agent, place, before) {
  if (agent === before || !placeOf(layout, agent) || !agentsIn(layout, place)) return layout
  const edit = (agents, here) => {
    const rest = agents.filter((id) => id !== agent)
    return here === place ? insert(rest, agent, before) : rest
  }
  return {
    pinned: edit(layout.pinned, 'pinned'),
    groups: layout.groups.map((group) => ({ ...group, agents: edit(group.agents, group.id) })),
  }
}

/**
 * Pins an agent at the end of the pinned ones, and puts an unpinned one at the start of the default group.
 * @type {(layout: Layout, agent: string) => Layout}
 */
export const togglePin = (layout, agent) =>
  layout.pinned.includes(agent) ? move(layout, agent, LOOSE, agentsIn(layout, LOOSE)?.[0]) : move(layout, agent, 'pinned')

/** @type {(layout: Layout, id: string, before?: string) => Layout} */
export function moveGroup(layout, id, before) {
  const group = layout.groups.find((one) => one.id === id)
  if (!group || id === before) return layout
  const rest = layout.groups.filter((one) => one !== group)
  return { ...layout, groups: insert(rest, group, rest.find((one) => one.id === before)) }
}

/** The item to stand before in order to move by one place; `null` when it can go no further. */
function next(list, item, step) {
  const at = list.indexOf(item) + step
  return at < 0 || at >= list.length ? null : list[step > 0 ? at + 1 : at]
}

/**
 * One place up or down. At the edge it returns the same layout.
 * @type {(layout: Layout, agent: string, step: 1 | -1) => Layout}
 */
export function shift(layout, agent, step) {
  const place = placeOf(layout, agent)
  const before = place && next(agentsIn(layout, place), agent, step)
  return place && before !== null ? move(layout, agent, place, before) : layout
}

/** @type {(layout: Layout, id: string, step: 1 | -1) => Layout} */
export function shiftGroup(layout, id, step) {
  // The empty default group is not visible, so it does not count as a place.
  const ids = layout.groups.filter((group) => group.id !== LOOSE || group.agents.length > 0).map((group) => group.id)
  const before = ids.includes(id) ? next(ids, id, step) : null
  return before === null ? layout : moveGroup(layout, id, before)
}

/**
 * A new group, with an agent right away if given.
 * @type {(layout: Layout, id: string, name: string, agent?: string) => Layout}
 */
export function addGroup(layout, id, name, agent) {
  const added = { ...layout, groups: [...layout.groups, { id, name: cleanName(name), agents: [] }] }
  return agent ? move(added, agent, id) : added
}

/** @type {(layout: Layout, id: string, change: Partial<Pick<Group, 'name' | 'collapsed'>>) => Layout} */
export const editGroup = (layout, id, change) => ({
  ...layout,
  groups: layout.groups.map((group) => (group.id === id ? { ...group, ...change } : group)),
})

/**
 * Agents from a removed group go to the end of the default one, which itself cannot be removed.
 * @type {(layout: Layout, id: string) => Layout}
 */
export function removeGroup(layout, id) {
  const gone = layout.groups.find((group) => group.id === id)
  if (!gone || id === LOOSE) return layout
  const groups = layout.groups.filter((group) => group !== gone)
  return { ...layout, groups: groups.map((group) => (group.id === LOOSE ? { ...group, agents: [...group.agents, ...gone.agents] } : group)) }
}
