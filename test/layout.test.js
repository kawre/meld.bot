import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addGroup, arrange, editGroup, move, moveGroup, placeOf, looseLast, removeGroup, sectionsOf, shift, shiftGroup, togglePin,
} from '../src/lib/layout.ts'

const team = ['byte', 'luna', 'atlas', 'spark']
const group = (id, agents = [], more = {}) => ({ id, name: id.toUpperCase(), agents, collapsed: false, ...more })
const loose = (agents, more) => group('main', agents, { name: 'No group', ...more })
/** Agents of the given group. */
const inside = (layout, id = 'main') => layout.groups.find((one) => one.id === id).agents
const ids = (layout) => layout.groups.map(({ id }) => id)
const base = arrange({ main: ['byte', 'luna'], groups: [group('g1', ['atlas', 'spark']), group('g2')] }, team)

test('without a record the whole team is in the default group', () => {
  for (const saved of [undefined, null, {}]) assert.deepEqual(arrange(saved, team), { pinned: [], groups: [loose(team)] })
})

test('removed agents disappear from the layout, and new ones go to the end of the default group', () => {
  const saved = { main: ['byte', 'former', 'atlas'], groups: [group('g1', ['ancient', 'luna'])] }
  assert.deepEqual(arrange(saved, team), { pinned: [], groups: [loose(['byte', 'atlas', 'spark']), group('g1', ['luna'])] })
})

test('the pinned ones are a section just like groups', () => {
  const pinned = arrange({ pinned: ['luna', 'former'], main: ['byte'], groups: [group('g1', ['luna', 'atlas'])] }, team)
  assert.deepEqual(pinned, { pinned: ['luna'], groups: [loose(['byte', 'spark']), group('g1', ['atlas'])] })
  assert.equal(placeOf(pinned, 'luna'), 'pinned')
  assert.deepEqual(move(pinned, 'atlas', 'pinned', 'luna').pinned, ['atlas', 'luna'])
  assert.deepEqual(inside(move(pinned, 'luna', 'g1', 'atlas'), 'g1'), ['luna', 'atlas'])
  assert.deepEqual(shift(move(pinned, 'byte', 'pinned'), 'byte', -1).pinned, ['byte', 'luna'])
  // A group must not pose as the pinned section.
  assert.deepEqual(ids(arrange({ groups: [group('pinned', ['luna'])] }, team)), ['main'])
})

test('the lead starts out pinned, but can be unpinned and moved like anyone', () => {
  const all = ['lead', ...team]
  const old = arrange({ main: ['luna'], groups: [] }, all, 'lead')
  assert.deepEqual([old.pinned, inside(old)], [['lead'], ['luna', 'byte', 'atlas', 'spark']])
  const free = togglePin(old, 'lead')
  assert.deepEqual([free.pinned, inside(free)[0]], [[], 'lead'])
  assert.deepEqual(arrange(free, all, 'lead'), free)
  assert.equal(placeOf(move(addGroup(free, 'g1', 'Work'), 'lead', 'g1'), 'lead'), 'g1')
  assert.deepEqual(togglePin(togglePin(free, 'luna'), 'lead').pinned, ['luna', 'lead'])
})

test('a damaged record neither breaks the panel nor loses agents', () => {
  for (const saved of [7, 'x', [], [1], { main: {}, groups: 'x' }, { groups: [null, 5, { id: 'g1' }, group('', ['byte'])] }]) {
    assert.deepEqual(arrange(saved, team), { pinned: [], groups: [loose(team)] })
  }
  // A repeated agent stays in the first place, and a repeated or nested group disappears.
  const saved = {
    main: ['byte', 'byte', 'luna', { id: 'g3' }],
    groups: [group('g1', ['byte', 'atlas', group('g3', ['spark'])]), group('g1', ['luna'])],
  }
  assert.deepEqual(arrange(saved, team), { pinned: [], groups: [loose(['luna', 'spark']), group('g1', ['byte', 'atlas'])] })
})

test('an agent moves to a new place and is only in one', () => {
  assert.deepEqual(inside(move(base, 'luna', 'main', 'byte')), ['luna', 'byte'])
  const inGroup = move(base, 'byte', 'g1', 'spark')
  assert.deepEqual([inside(inGroup), inside(inGroup, 'g1')], [['luna'], ['atlas', 'byte', 'spark']])
  assert.deepEqual(inside(move(base, 'atlas', 'main')), ['byte', 'luna', 'atlas'])
  assert.deepEqual(inside(move(base, 'atlas', 'g1'), 'g1'), ['spark', 'atlas'])
  assert.equal(placeOf(move(base, 'atlas', 'g2'), 'atlas'), 'g2')
})

test('an impossible move changes nothing', () => {
  assert.equal(move(base, 'byte', 'main', 'byte'), base)
  assert.equal(move(base, 'meldbot', 'main'), base)
  // A group is not an agent, so it cannot go into another group.
  assert.equal(move(base, 'g1', 'g2'), base)
  assert.equal(move(base, 'luna', 'none'), base)
  assert.equal(moveGroup(base, 'none'), base)
})

test('moving by one place stops at the edge', () => {
  assert.deepEqual(inside(shift(base, 'spark', -1), 'g1'), ['spark', 'atlas'])
  assert.deepEqual(inside(shift(base, 'atlas', 1), 'g1'), ['spark', 'atlas'])
  const three = arrange(null, ['a', 'b', 'c'])
  assert.deepEqual(inside(shift(three, 'a', 1)), ['b', 'a', 'c'])
  assert.equal(shift(base, 'atlas', -1), base)
  assert.equal(shift(base, 'spark', 1), base)
  assert.deepEqual(ids(shiftGroup(base, 'g2', -1)), ['main', 'g2', 'g1'])
  assert.deepEqual(ids(shiftGroup(base, 'g1', 1)), ['main', 'g2', 'g1'])
  assert.deepEqual(ids(shiftGroup(base, 'g1', -1)), ['g1', 'main', 'g2'])
  assert.equal(shiftGroup(base, 'main', -1), base)
  // The empty default group is not visible, so it is not a place to be passed.
  const full = arrange({ main: [], groups: [group('g1', team), group('g2')] }, team)
  assert.equal(shiftGroup(full, 'g1', -1), full)
})

test('a group can be added, changed, moved and removed without losing agents', () => {
  const added = addGroup(base, 'g3', '  Learning \n languages ', 'luna')
  assert.deepEqual([inside(added), added.groups[3]], [['byte'], { id: 'g3', name: 'Learning languages', agents: ['luna'] }])
  assert.equal(editGroup(base, 'g1', { collapsed: true }).groups[1].collapsed, true)
  assert.deepEqual(ids(moveGroup(added, 'g3', 'g1')), ['main', 'g3', 'g1', 'g2'])
  const removed = removeGroup(base, 'g1')
  assert.deepEqual([inside(removed), ids(removed)], [['byte', 'luna', 'atlas', 'spark'], ['main', 'g2']])
})

test('the default group always exists, has a fixed name and cannot be removed', () => {
  const saved = { pinned: [], groups: [group('g1', ['luna']), group('main', ['atlas', 'byte'], { name: 'Other', collapsed: true })] }
  const layout = arrange(saved, team)
  assert.deepEqual(layout.groups, [group('g1', ['luna']), loose(['atlas', 'byte', 'spark'], { collapsed: true })])
  assert.deepEqual(arrange(layout, team), layout)
  assert.equal(removeGroup(layout, 'main'), layout)
  // The only group has no header, so it cannot stay folded.
  assert.deepEqual(arrange(removeGroup(layout, 'g1'), team).groups, [loose(['atlas', 'byte', 'spark', 'luna'])])
  assert.deepEqual(ids(moveGroup(layout, 'main', 'g1')), ['main', 'g1'])
})

test('the empty default group waits at the end of the list', () => {
  assert.equal(looseLast(base), base)
  const full = arrange({ main: [], groups: [group('g1', team), group('g2')] }, team)
  assert.deepEqual(ids(looseLast(full)), ['g1', 'g2', 'main'])
  assert.equal(looseLast(looseLast(full)).groups.length, 3)
  const only = arrange(null, [])
  assert.equal(looseLast(only), only)
})

test('every group has a name, unless it is the only one', () => {
  assert.deepEqual(sectionsOf(base).map(({ group: named }) => named?.name), [undefined, 'No group', 'G1', 'G2'])
  assert.deepEqual(sectionsOf(arrange(null, team)).map(({ id, group: named }) => [id, named]), [['pinned', undefined], ['main', undefined]])
})
