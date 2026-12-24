// Editing groups on the phone: list rows, drop spots and what they mean for the layout.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellAt, gridHeight, gridOf } from '../mobile/src/crew/grid.ts'
import { drop, groupSpan, landingOf, lineAt, linesOf, nearest, pinsHeight, placeAt, restOf, slotsOf, topAt, withHeld } from '../mobile/src/crew/lines.ts'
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
const HEIGHT = { agent: 78, group: 48, hole: 36, add: 56 }
const heightOf = ({ kind }) => HEIGHT[kind]
const sizes = { width: 390, scale: 1, tile: 138, row: 78, kept: 0, heightOf }
const PINS = gridHeight(1, gridOf(1, 390), 138)
const row = (index) => ({ index, pinned: false })
const agent = (id) => ({ kind: 'agent', id })
const group = (id) => ({ kind: 'group', id })
const keys = (lines) => lines.map(({ key }) => key)

/** The layout after dropping a card whose top is at height `top`. */
function dropped(held, top, from = layout) {
  const rest = restOf(linesOf(from, true), held)
  return drop(from, held, placeAt(rest, nearest(slotsOf(rest, held, sizes), top), held))
}
/** The top of a row in the list without the lifted item. */
function topOf(key, held) {
  const rest = restOf(linesOf(layout, true), held)
  const at = keys(rest).indexOf(key)
  assert.ok(at >= 0, key)
  return topAt(rest, at, sizes)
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
  assert.deepEqual(inside(dropped(agent('byte'), 9999, { ...empty, groups: [...empty.groups].reverse() })), ['byte'])
})

test('an agent goes into a group, even an empty or folded one, and back to the default one', () => {
  const luna = agent('luna')
  assert.deepEqual(inside(dropped(luna, topOf('agent:atlas', luna)), 'g1'), ['luna', 'atlas'])
  assert.deepEqual(inside(dropped(luna, topOf('group:g2', luna)), 'g1'), ['atlas', 'luna'])
  assert.deepEqual(inside(dropped(luna, topOf('hole:g2', luna)), 'g2'), ['luna'])
  assert.deepEqual(inside(dropped(luna, topOf('add', luna)), 'g3'), ['spark', 'luna'])
  assert.deepEqual(inside(dropped(agent('atlas'), topOf('agent:luna', agent('atlas')))), ['byte', 'atlas', 'luna'])
})

test('above the list there are only the pinned ones, and nobody gets below the new group button', () => {
  assert.deepEqual(dropped(agent('luna'), -500).pinned.toSorted(), ['luna', 'meldbot'])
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
    const top = topAt(lines, at, sizes)
    const spot = nearest(slotsOf(rest, held, sizes, top - topAt(rest, from, sizes)), top)
    assert.deepEqual(spot, { index: from, pinned: false, top })
    assert.deepEqual(drop(layout, held, placeAt(rest, spot, held)), layout)
  }
})

test('the list without the lifted item is the same before and after the drop, so the card does not jump', () => {
  for (const held of [agent('meldbot'), agent('byte'), agent('luna'), agent('atlas'), group('main'), group('g1'), group('g3')]) {
    const rest = restOf(linesOf(layout, true), held)
    for (const spot of slotsOf(rest, held, sizes)) {
      const after = linesOf(drop(layout, held, placeAt(rest, spot, held)), true)
      const kept = keys(restOf(after, held))
      // A folded group hides the agent, so there is nothing to subtract.
      assert.deepEqual(kept, keys(rest), `${held.id} ${spot.index}`)
    }
  }
})

test('the last agent leaves an empty group behind, and one coming back takes its place', () => {
  const lines = linesOf(layout, true)
  const atlas = agent('atlas')
  const rest = restOf(lines, atlas)
  assert.ok(keys(rest).includes('hole:g1'))
  const held = lines.find(({ key }) => key === 'agent:atlas')
  assert.deepEqual(keys(withHeld(rest, row(keys(rest).indexOf('hole:g1')), held)), keys(lines))
})

test("the highlight covers the group's name and all its agents, the lifted one included", () => {
  const lines = linesOf(layout, true)
  assert.deepEqual(groupSpan(lines, 'g1', sizes), { top: PINS + 48 + 2 * 78, height: 48 + 78 })
  assert.deepEqual(groupSpan(lines, 'main', sizes), { top: PINS, height: 48 + 2 * 78 })
  assert.equal(groupSpan(lines, 'none', sizes), null)
  const luna = agent('luna')
  const rest = restOf(lines, luna)
  const held = lines.find(({ key }) => key === 'agent:luna')
  const heightIn = (id, before) => groupSpan(withHeld(rest, row(keys(rest).indexOf(before)), held), id, sizes).height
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
  assert.deepEqual(inside(dropped(agent('luna'), 70, { ...none, groups: none.groups.slice(0, 1) })), ['luna', 'byte', 'meldbot'])
})

test('a target that disappeared on another device does not lose the agent', () => {
  const luna = agent('luna')
  const rest = restOf(linesOf(layout, true), luna)
  const target = placeAt(rest, row(keys(rest).indexOf('agent:atlas')), luna)
  const changed = arrange({ main: ['luna', 'byte', 'atlas'], groups: [] }, team, 'meldbot')
  assert.deepEqual(drop(changed, luna, target), changed)
})

const five = arrange({ pinned: ['byte', 'luna', 'atlas'], groups: [{ id: 'g1', name: 'Work', agents: ['spark'] }] }, team, 'meldbot')
const tileOf = (from, id) => {
  const at = from.pinned.indexOf(id)
  const { x, y } = cellAt(gridOf(from.pinned.length, 390), at, sizes.tile)
  return { x, top: y + (sizes.tile - sizes.row) / 2 }
}
function pinDrop(from, held, { top, x }) {
  const lines = linesOf(from, true)
  const rest = restOf(lines, held)
  const kept = from.pinned.includes(held.id) ? pinsHeight(lines, sizes) : 0
  return drop(from, held, placeAt(rest, nearest(slotsOf(rest, held, { ...sizes, kept }), top, x), held))
}

test('the pinned grid fits small phones, tablets and enlarged text', () => {
  for (const width of [320, 360, 390, 430, 768, 1024]) {
    for (const scale of [1, 1.35, 2, 3.1]) {
      for (let count = 1; count < 9; count++) {
        const { columns, cell, left } = gridOf(count, width, scale)
        assert.ok(cell >= 44 && left >= 8 && left * 2 + columns * cell + (columns - 1) * 5 <= width + 0.01, `${width} ${scale} ${count}`)
      }
    }
  }
  assert.deepEqual([1, 2, 3, 4, 7].map((count) => gridOf(count, 390).columns), [1, 2, 3, 3, 3])
  assert.equal(gridOf(4, 320).columns, 3)
  assert.equal(gridOf(4, 390, 2).columns, 1)
})

test('a touch finds the tile under the finger, and nothing beside the tiles', () => {
  const lines = linesOf(five, true)
  for (const id of five.pinned) assert.equal(lineAt(lines, tileOf(five, id).x, tileOf(five, id).top + 39, sizes).id, id)
  assert.equal(lineAt(lines, 380, tileOf(five, 'atlas').top + 39, sizes), undefined)
  assert.equal(lineAt(lines, 200, pinsHeight(lines, sizes) + 10, sizes).kind, 'group')
})

test('a tile moves left and right and between rows, and stays where it was lifted from', () => {
  for (const id of five.pinned) assert.deepEqual(pinDrop(five, agent(id), tileOf(five, id)), five, id)
  assert.deepEqual(pinDrop(five, agent('meldbot'), tileOf(five, 'luna')).pinned, ['byte', 'luna', 'meldbot', 'atlas'])
  assert.deepEqual(pinDrop(five, agent('atlas'), tileOf(five, 'byte')).pinned, ['meldbot', 'atlas', 'byte', 'luna'])
  assert.deepEqual(pinDrop(five, agent('byte'), tileOf(five, 'atlas')).pinned, ['meldbot', 'luna', 'atlas', 'byte'])
})

test('an agent from the list is pinned beside the tile it is dropped at', () => {
  const luna = tileOf(five, 'luna')
  assert.deepEqual(pinDrop(five, agent('spark'), { ...luna, x: luna.x - 20 }).pinned, ['meldbot', 'byte', 'spark', 'luna', 'atlas'])
  assert.deepEqual(pinDrop(five, agent('spark'), { ...tileOf(five, 'atlas'), x: 360 }).pinned, ['meldbot', 'byte', 'luna', 'atlas', 'spark'])
})

test('the first agent is pinned in the empty section, and the last one can be unpinned', () => {
  const none = arrange({ pinned: [], groups: [{ id: 'main', agents: ['meldbot', 'byte'] }] }, ['meldbot', 'byte'], 'meldbot')
  assert.equal(keys(linesOf(none, true))[0], 'hole:pinned')
  assert.ok(!keys(linesOf(none, false)).includes('hole:pinned'))
  assert.deepEqual(pinDrop(none, agent('byte'), { top: 0, x: 360 }).pinned, ['byte'])
  assert.deepEqual(pinDrop(none, agent('meldbot'), { top: 64, x: 360 }), none)
  const one = move(none, 'byte', 'pinned')
  assert.deepEqual(pinDrop(one, agent('byte'), tileOf(one, 'byte')), one)
  assert.deepEqual(pinDrop(one, agent('byte'), { top: 9999, x: 200 }), arrange({ pinned: [], groups: [{ id: 'main', agents: ['meldbot', 'byte'] }] }, ['meldbot', 'byte'], 'meldbot'))
})

test('a dropped card comes to rest exactly where its row or tile will be', () => {
  for (const id of team) {
    const rest = restOf(linesOf(five, true), agent(id))
    const held = linesOf(five, true).find(({ key }) => key === `agent:${id}`)
    for (const spot of slotsOf(rest, agent(id), sizes)) {
      const after = drop(five, agent(id), placeAt(rest, spot, agent(id)))
      const landing = landingOf(rest, spot, held, sizes)
      if (spot.pinned) assert.deepEqual(landing, { top: tileOf(after, id).top, x: tileOf(after, id).x })
      else {
        const lines = linesOf(after, true)
        const at = keys(lines).indexOf(`agent:${id}`)
        if (at >= 0) assert.equal(landing.top, topAt(lines, at, sizes))
      }
    }
  }
})
