import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addGroup, arrange, editGroup, move, moveGroup, placeOf, removeGroup, shift, shiftGroup, togglePin } from '../src/lib/layout.ts'

const team = ['byte', 'luna', 'atlas', 'iskra']
const group = (id, agents = [], more = {}) => ({ id, name: id.toUpperCase(), agents, collapsed: false, ...more })
const base = arrange({ main: ['byte', 'luna'], groups: [group('g1', ['atlas', 'iskra']), group('g2')] }, team)

test('bez zapisu cały zespół jest na głównej liście', () => {
  for (const saved of [undefined, null, {}]) assert.deepEqual(arrange(saved, team), { pinned: [], main: team, groups: [] })
})

test('usunięci agenci znikają z układu, a nowi trafiają na koniec głównej listy', () => {
  const saved = { main: ['byte', 'stary', 'atlas'], groups: [group('g1', ['dawny', 'luna'])] }
  assert.deepEqual(arrange(saved, team), { pinned: [], main: ['byte', 'atlas', 'iskra'], groups: [group('g1', ['luna'])] })
})

test('przypięci są taką samą sekcją jak zespół i grupy', () => {
  const pinned = arrange({ pinned: ['luna', 'stary'], main: ['byte'], groups: [group('g1', ['luna', 'atlas'])] }, team)
  assert.deepEqual(pinned, { pinned: ['luna'], main: ['byte', 'iskra'], groups: [group('g1', ['atlas'])] })
  assert.equal(placeOf(pinned, 'luna'), 'pinned')
  assert.deepEqual(move(pinned, 'atlas', 'pinned', 'luna').pinned, ['atlas', 'luna'])
  assert.deepEqual(move(pinned, 'luna', 'g1', 'atlas').groups[0].agents, ['luna', 'atlas'])
  assert.deepEqual(shift(move(pinned, 'byte', 'pinned'), 'byte', -1).pinned, ['byte', 'luna'])
  // Grupa nie może udawać żadnej ze stałych sekcji.
  assert.deepEqual(arrange({ groups: [group('pinned', ['luna'])] }, team).groups, [])
})

test('szef jest na początku przypięty, ale można go odpiąć i przestawiać jak każdego', () => {
  const all = ['szef', ...team]
  const old = arrange({ main: ['luna'], groups: [] }, all, 'szef')
  assert.deepEqual([old.pinned, old.main], [['szef'], ['luna', 'byte', 'atlas', 'iskra']])
  const free = togglePin(old, 'szef')
  assert.deepEqual([free.pinned, free.main[0]], [[], 'szef'])
  assert.deepEqual(arrange(free, all, 'szef'), free)
  assert.equal(placeOf(move(addGroup(free, 'g1', 'Praca'), 'szef', 'g1'), 'szef'), 'g1')
  assert.deepEqual(togglePin(togglePin(free, 'luna'), 'szef').pinned, ['luna', 'szef'])
})

test('uszkodzony zapis nie psuje panelu ani nie gubi agentów', () => {
  for (const saved of [7, 'x', [], [1], { main: {}, groups: 'x' }, { groups: [null, 5, { id: 'g1' }, group('', ['byte'])] }]) {
    assert.deepEqual(arrange(saved, team), { pinned: [], main: team, groups: [] })
  }
  // Powtórzony agent zostaje w pierwszym miejscu, a powtórzona albo zagnieżdżona grupa znika.
  const saved = {
    main: ['byte', 'byte', 'luna', { id: 'g3' }],
    groups: [group('g1', ['byte', 'atlas', group('g3', ['iskra'])]), group('g1', ['luna']), group('main', ['luna'])],
  }
  assert.deepEqual(arrange(saved, team), { pinned: [], main: ['luna', 'iskra'], groups: [group('g1', ['byte', 'atlas'])] })
})

test('agent przechodzi w nowe miejsce i jest tylko w jednym', () => {
  assert.deepEqual(move(base, 'luna', 'main', 'byte').main, ['luna', 'byte'])
  const inGroup = move(base, 'byte', 'g1', 'iskra')
  assert.deepEqual([inGroup.main, inGroup.groups[0].agents], [['luna'], ['atlas', 'byte', 'iskra']])
  assert.deepEqual(move(base, 'atlas', 'main').main, ['byte', 'luna', 'atlas'])
  assert.deepEqual(move(base, 'atlas', 'g1').groups[0].agents, ['iskra', 'atlas'])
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
  assert.deepEqual(shift(base, 'iskra', -1).groups[0].agents, ['iskra', 'atlas'])
  assert.deepEqual(shift(base, 'atlas', 1).groups[0].agents, ['iskra', 'atlas'])
  const three = arrange(null, ['a', 'b', 'c'])
  assert.deepEqual(shift(three, 'a', 1).main, ['b', 'a', 'c'])
  assert.equal(shift(base, 'atlas', -1), base)
  assert.equal(shift(base, 'iskra', 1), base)
  assert.deepEqual(shiftGroup(base, 'g2', -1).groups.map(({ id }) => id), ['g2', 'g1'])
  assert.deepEqual(shiftGroup(base, 'g1', 1).groups.map(({ id }) => id), ['g2', 'g1'])
  assert.equal(shiftGroup(base, 'g1', -1), base)
})

test('grupę można dodać, zmienić, przestawić i usunąć bez utraty agentów', () => {
  const added = addGroup(base, 'g3', '  Nauka \n języków ', 'luna')
  assert.deepEqual([added.main, added.groups[2]], [['byte'], { id: 'g3', name: 'Nauka języków', agents: ['luna'] }])
  assert.equal(editGroup(base, 'g1', { collapsed: true }).groups[0].collapsed, true)
  assert.deepEqual(moveGroup(added, 'g3', 'g1').groups.map(({ id }) => id), ['g3', 'g1', 'g2'])
  const removed = removeGroup(base, 'g1')
  assert.deepEqual([removed.main, removed.groups.map(({ id }) => id)], [['byte', 'luna', 'atlas', 'iskra'], ['g2']])
})
