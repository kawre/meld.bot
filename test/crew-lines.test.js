// Editing groups on the phone: list rows, drop spots and what they mean for the layout.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drop, groupSpan, linesOf, nearest, placeAt, restOf, slotsOf, withHeld } from '../mobile/src/crew/lines.ts'
import { arrange, move } from '../src/lib/layout.ts'

const team = ['meldbot', 'byte', 'luna', 'atlas', 'spark']
const layout = arrange({
  main: ['byte', 'luna'],
  groups: [
    { id: 'g1', name: 'Work', agents: ['atlas'] },
    { id: 'g2', name: 'Empty', agents: [] },
    { id: 'g3', name: 'Folded', agents: ['spark'], collapsed: true },
  ],
}, team, 'meldbot')
/** Agents of the given group. */
const inside = (from, id = 'main') => from.groups.find((one) => one.id === id).agents
const HEIGHT = { pinned: 78, agent: 78, group: 48, hole: 36, add: 56 }
const heightOf = ({ kind }) => HEIGHT[kind]
const agent = (id) => ({ kind: 'agent', id })
const group = (id) => ({ kind: 'group', id })
const keys = (lines) => lines.map(({ key }) => key)

/** The layout after dropping a card whose top is at height `top`. */
function dropped(held, top, from = layout) {
  const rest = restOf(linesOf(from, true), held)
  return drop(from, held, placeAt(rest, nearest(slotsOf(rest, held, heightOf), top).index, held))
}
/** The top of a row in the list without the lifted item. */
function topOf(key, held) {
  const rest = restOf(linesOf(layout, true), held)
  const at = keys(rest).indexOf(key)
  assert.ok(at >= 0, key)
  return rest.slice(0, at).reduce((sum, line) => sum + heightOf(line), 0)
}

test("rows follow the layout's order, and a folded group hides its agents", () => {
  assert.deepEqual(keys(linesOf(layout, true)), [
    'agent:meldbot', 'group:main', 'agent:byte', 'agent:luna', 'group:g1', 'agent:atlas', 'group:g2', 'hole:g2', 'group:g3', 'add',
  ])
  assert.deepEqual(keys(linesOf(arrange(null, ['meldbot', 'byte'], 'meldbot'), false)), ['agent:meldbot', 'agent:byte'])
})

test('the empty default group shows only while editing, because agents need somewhere to return', () => {
  const empty = arrange({ main: [], groups: [{ id: 'g1', name: 'A', agents: ['byte'] }] }, ['meldbot', 'byte'], 'meldbot')
  assert.ok(keys(linesOf(empty, true)).includes('group:main'))
  assert.ok(!keys(linesOf(empty, false)).includes('group:main'))
  assert.deepEqual(inside(dropped(agent('byte'), 126, empty)), ['byte'])
})

test('an agent goes into a group, even an empty or folded one, and back to the default one', () => {
  const luna = agent('luna')
  assert.deepEqual(inside(dropped(luna, topOf('agent:atlas', luna)), 'g1'), ['luna', 'atlas'])
  assert.deepEqual(inside(dropped(luna, topOf('group:g2', luna)), 'g1'), ['atlas', 'luna'])
  assert.deepEqual(inside(dropped(luna, topOf('hole:g2', luna)), 'g2'), ['luna'])
  assert.deepEqual(inside(dropped(luna, topOf('add', luna)), 'g3'), ['spark', 'luna'])
  assert.deepEqual(inside(dropped(agent('atlas'), topOf('agent:luna', agent('atlas')))), ['byte', 'atlas', 'luna'])
})

test('nobody gets above the pinned ones or below the new group button', () => {
  assert.deepEqual(inside(dropped(agent('luna'), -500)), ['luna', 'byte'])
  assert.deepEqual(inside(dropped(agent('byte'), 9999), 'g3'), ['spark', 'byte'])
})

test('a group lands between other groups together with its agents', () => {
  assert.deepEqual(restOf(linesOf(layout, true), group('g1')).some(({ key }) => key === 'agent:atlas'), false)
  assert.deepEqual(dropped(group('g3'), 0).groups.map(({ id }) => id), ['g3', 'main', 'g1', 'g2'])
  assert.deepEqual(dropped(group('g1'), 9999).groups.map(({ id }) => id), ['main', 'g2', 'g3', 'g1'])
  assert.deepEqual(inside(dropped(group('g1'), 9999), 'g1'), ['atlas'])
})

test('while a group is moved, only the names of the others remain', () => {
  assert.deepEqual(keys(restOf(linesOf(layout, true), group('g2'))), ['agent:meldbot', 'group:main', 'group:g1', 'group:g3', 'add'])
})

test('dropping an item where it was lifted from changes nothing', () => {
  const lines = linesOf(layout, true)
  for (const held of [agent('byte'), agent('luna'), agent('atlas'), group('main'), group('g1'), group('g2'), group('g3')]) {
    const at = lines.findIndex(({ key }) => key === `${held.kind}:${held.id}`)
    const from = restOf(lines.slice(0, at), held).length
    const rest = restOf(lines, held)
    // The space above folded groups leaves the lifted header where it was.
    const sum = (some) => some.reduce((all, line) => all + heightOf(line), 0)
    const top = sum(lines.slice(0, at))
    const spot = nearest(slotsOf(rest, held, heightOf, top - sum(rest.slice(0, from))), top)
    assert.deepEqual(spot, { index: from, top })
    assert.deepEqual(drop(layout, held, placeAt(rest, spot.index, held)), layout)
  }
})

test('the list without the lifted item is the same before and after the drop, so the card does not jump', () => {
  for (const held of [agent('byte'), agent('luna'), agent('atlas'), group('main'), group('g1'), group('g3')]) {
    const rest = restOf(linesOf(layout, true), held)
    for (const { index } of slotsOf(rest, held, heightOf)) {
      const after = linesOf(drop(layout, held, placeAt(rest, index, held)), true)
      const kept = keys(restOf(after, held))
      // A folded group hides the agent, so there is nothing to subtract.
      assert.deepEqual(kept, keys(rest), `${held.id} ${index}`)
    }
  }
})

test('the last agent leaves an empty group behind, and one coming back takes its place', () => {
  const lines = linesOf(layout, true)
  const atlas = agent('atlas')
  const rest = restOf(lines, atlas)
  assert.ok(keys(rest).includes('hole:g1'))
  const held = lines.find(({ key }) => key === 'agent:atlas')
  assert.deepEqual(keys(withHeld(rest, keys(rest).indexOf('hole:g1'), held)), keys(lines))
})

test("the highlight covers the group's name and all its agents, the lifted one included", () => {
  const lines = linesOf(layout, true)
  assert.deepEqual(groupSpan(lines, 'g1', heightOf), { top: 78 + 48 + 2 * 78, height: 48 + 78 })
  assert.deepEqual(groupSpan(lines, 'main', heightOf), { top: 78, height: 48 + 2 * 78 })
  assert.equal(groupSpan(lines, 'none', heightOf), null)
  const luna = agent('luna')
  const rest = restOf(lines, luna)
  const held = lines.find(({ key }) => key === 'agent:luna')
  const heightIn = (id, before) => groupSpan(withHeld(rest, keys(rest).indexOf(before), held), id, heightOf).height
  assert.equal(heightIn('g1', 'agent:atlas'), 48 + 2 * 78)
  assert.equal(heightIn('g2', 'hole:g2'), 48 + 78)
  assert.equal(heightIn('g3', 'add'), 48 + 78)
})

test('an unpinned lead goes to the default group and moves like the others, and pinned ones stay on top', () => {
  const loose = move(move(layout, 'meldbot', 'main', 'byte'), 'atlas', 'pinned')
  assert.deepEqual(keys(linesOf(loose, true)).slice(0, 3), ['agent:atlas', 'group:main', 'agent:meldbot'])
  const down = dropped(agent('meldbot'), 9999, loose)
  assert.deepEqual([down.pinned, inside(down, 'g3')], [['atlas'], ['spark', 'meldbot']])
  const none = move(layout, 'meldbot', 'main')
  assert.deepEqual(inside(dropped(agent('luna'), -500, { ...none, groups: none.groups.slice(0, 1) })), ['luna', 'byte', 'meldbot'])
})

test('a target that disappeared on another device does not lose the agent', () => {
  const luna = agent('luna')
  const rest = restOf(linesOf(layout, true), luna)
  const target = placeAt(rest, keys(rest).indexOf('agent:atlas'), luna)
  const changed = arrange({ main: ['luna', 'byte', 'atlas'], groups: [] }, team, 'meldbot')
  assert.deepEqual(drop(changed, luna, target), changed)
})
