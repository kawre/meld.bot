import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addGroup, arrange, editGroup, move, moveGroup, placeOf, looseLast, removeGroup, sectionsOf, shift, shiftGroup, togglePin,
} from '../src/lib/layout.ts'

const team = ['byte', 'luna', 'atlas', 'iskra']
const group = (id, agents = [], more = {}) => ({ id, name: id.toUpperCase(), agents, collapsed: false, ...more })
const loose = (agents, more) => group('main', agents, { name: 'Bez grupy', ...more })
/** Agenci wskazanej grupy. */
const inside = (layout, id = 'main') => layout.groups.find((one) => one.id === id).agents
const ids = (layout) => layout.groups.map(({ id }) => id)
const base = arrange({ main: ['byte', 'luna'], groups: [group('g1', ['atlas', 'iskra']), group('g2')] }, team)

test('bez zapisu cały zespół jest w domyślnej grupie', () => {
  for (const saved of [undefined, null, {}]) assert.deepEqual(arrange(saved, team), { pinned: [], groups: [loose(team)] })
})

test('usunięci agenci znikają z układu, a nowi trafiają na koniec domyślnej grupy', () => {
  const saved = { main: ['byte', 'stary', 'atlas'], groups: [group('g1', ['dawny', 'luna'])] }
  assert.deepEqual(arrange(saved, team), { pinned: [], groups: [loose(['byte', 'atlas', 'iskra']), group('g1', ['luna'])] })
})

test('przypięci są taką samą sekcją jak grupy', () => {
  const pinned = arrange({ pinned: ['luna', 'stary'], main: ['byte'], groups: [group('g1', ['luna', 'atlas'])] }, team)
  assert.deepEqual(pinned, { pinned: ['luna'], groups: [loose(['byte', 'iskra']), group('g1', ['atlas'])] })
  assert.equal(placeOf(pinned, 'luna'), 'pinned')
  assert.deepEqual(move(pinned, 'atlas', 'pinned', 'luna').pinned, ['atlas', 'luna'])
  assert.deepEqual(inside(move(pinned, 'luna', 'g1', 'atlas'), 'g1'), ['luna', 'atlas'])
  assert.deepEqual(shift(move(pinned, 'byte', 'pinned'), 'byte', -1).pinned, ['byte', 'luna'])
  // Grupa nie może udawać przypiętych.
  assert.deepEqual(ids(arrange({ groups: [group('pinned', ['luna'])] }, team)), ['main'])
})

test('szef jest na początku przypięty, ale można go odpiąć i przestawiać jak każdego', () => {
  const all = ['szef', ...team]
  const old = arrange({ main: ['luna'], groups: [] }, all, 'szef')
  assert.deepEqual([old.pinned, inside(old)], [['szef'], ['luna', 'byte', 'atlas', 'iskra']])
  const free = togglePin(old, 'szef')
  assert.deepEqual([free.pinned, inside(free)[0]], [[], 'szef'])
  assert.deepEqual(arrange(free, all, 'szef'), free)
  assert.equal(placeOf(move(addGroup(free, 'g1', 'Praca'), 'szef', 'g1'), 'szef'), 'g1')
  assert.deepEqual(togglePin(togglePin(free, 'luna'), 'szef').pinned, ['luna', 'szef'])
})

test('uszkodzony zapis nie psuje panelu ani nie gubi agentów', () => {
  for (const saved of [7, 'x', [], [1], { main: {}, groups: 'x' }, { groups: [null, 5, { id: 'g1' }, group('', ['byte'])] }]) {
    assert.deepEqual(arrange(saved, team), { pinned: [], groups: [loose(team)] })
  }
  // Powtórzony agent zostaje w pierwszym miejscu, a powtórzona albo zagnieżdżona grupa znika.
  const saved = {
    main: ['byte', 'byte', 'luna', { id: 'g3' }],
    groups: [group('g1', ['byte', 'atlas', group('g3', ['iskra'])]), group('g1', ['luna'])],
  }
  assert.deepEqual(arrange(saved, team), { pinned: [], groups: [loose(['luna', 'iskra']), group('g1', ['byte', 'atlas'])] })
})

test('agent przechodzi w nowe miejsce i jest tylko w jednym', () => {
  assert.deepEqual(inside(move(base, 'luna', 'main', 'byte')), ['luna', 'byte'])
  const inGroup = move(base, 'byte', 'g1', 'iskra')
  assert.deepEqual([inside(inGroup), inside(inGroup, 'g1')], [['luna'], ['atlas', 'byte', 'iskra']])
  assert.deepEqual(inside(move(base, 'atlas', 'main')), ['byte', 'luna', 'atlas'])
  assert.deepEqual(inside(move(base, 'atlas', 'g1'), 'g1'), ['iskra', 'atlas'])
  assert.equal(placeOf(move(base, 'atlas', 'g2'), 'atlas'), 'g2')
})

test('niemożliwe przeniesienie nic nie zmienia', () => {
  assert.equal(move(base, 'byte', 'main', 'byte'), base)
  assert.equal(move(base, 'meldbot', 'main'), base)
  // Grupa nie jest agentem, więc nie wejdzie do innej grupy.
  assert.equal(move(base, 'g1', 'g2'), base)
  assert.equal(move(base, 'luna', 'brak'), base)
  assert.equal(moveGroup(base, 'brak'), base)
})

test('przesuwanie o jedno miejsce zatrzymuje się na skraju', () => {
  assert.deepEqual(inside(shift(base, 'iskra', -1), 'g1'), ['iskra', 'atlas'])
  assert.deepEqual(inside(shift(base, 'atlas', 1), 'g1'), ['iskra', 'atlas'])
  const three = arrange(null, ['a', 'b', 'c'])
  assert.deepEqual(inside(shift(three, 'a', 1)), ['b', 'a', 'c'])
  assert.equal(shift(base, 'atlas', -1), base)
  assert.equal(shift(base, 'iskra', 1), base)
  assert.deepEqual(ids(shiftGroup(base, 'g2', -1)), ['main', 'g2', 'g1'])
  assert.deepEqual(ids(shiftGroup(base, 'g1', 1)), ['main', 'g2', 'g1'])
  assert.deepEqual(ids(shiftGroup(base, 'g1', -1)), ['g1', 'main', 'g2'])
  assert.equal(shiftGroup(base, 'main', -1), base)
  // Pustej domyślnej grupy nie widać, więc nie jest miejscem, które trzeba omijać.
  const full = arrange({ main: [], groups: [group('g1', team), group('g2')] }, team)
  assert.equal(shiftGroup(full, 'g1', -1), full)
})

test('grupę można dodać, zmienić, przestawić i usunąć bez utraty agentów', () => {
  const added = addGroup(base, 'g3', '  Nauka \n języków ', 'luna')
  assert.deepEqual([inside(added), added.groups[3]], [['byte'], { id: 'g3', name: 'Nauka języków', agents: ['luna'] }])
  assert.equal(editGroup(base, 'g1', { collapsed: true }).groups[1].collapsed, true)
  assert.deepEqual(ids(moveGroup(added, 'g3', 'g1')), ['main', 'g3', 'g1', 'g2'])
  const removed = removeGroup(base, 'g1')
  assert.deepEqual([inside(removed), ids(removed)], [['byte', 'luna', 'atlas', 'iskra'], ['main', 'g2']])
})

test('domyślna grupa jest zawsze, ma stałą nazwę i nie da się jej usunąć', () => {
  const saved = { pinned: [], groups: [group('g1', ['luna']), group('main', ['atlas', 'byte'], { name: 'Inna', collapsed: true })] }
  const layout = arrange(saved, team)
  assert.deepEqual(layout.groups, [group('g1', ['luna']), loose(['atlas', 'byte', 'iskra'], { collapsed: true })])
  assert.deepEqual(arrange(layout, team), layout)
  assert.equal(removeGroup(layout, 'main'), layout)
  // Jedyna grupa nie ma nagłówka, więc nie może zostać zwinięta.
  assert.deepEqual(arrange(removeGroup(layout, 'g1'), team).groups, [loose(['atlas', 'byte', 'iskra', 'luna'])])
  assert.deepEqual(ids(moveGroup(layout, 'main', 'g1')), ['main', 'g1'])
})

test('pusta domyślna grupa czeka na końcu listy', () => {
  assert.equal(looseLast(base), base)
  const full = arrange({ main: [], groups: [group('g1', team), group('g2')] }, team)
  assert.deepEqual(ids(looseLast(full)), ['g1', 'g2', 'main'])
  assert.equal(looseLast(looseLast(full)).groups.length, 3)
  const only = arrange(null, [])
  assert.equal(looseLast(only), only)
})

test('nazwę ma każda grupa, chyba że jest jedyna', () => {
  assert.deepEqual(sectionsOf(base).map(({ group: named }) => named?.name), [undefined, 'Bez grupy', 'G1', 'G2'])
  assert.deepEqual(sectionsOf(arrange(null, team)).map(({ id, group: named }) => [id, named]), [['pinned', undefined], ['main', undefined]])
})
