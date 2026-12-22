import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addGroup, arrange, editGroup, move, moveGroup, placeOf, removeGroup, shift, shiftGroup } from '../src/lib/layout.ts'

const team = ['byte', 'luna', 'atlas', 'iskra']
const group = (id, agents = [], more = {}) => ({ id, name: id.toUpperCase(), agents, collapsed: false, ...more })
const base = arrange({ pinned: ['byte'], main: ['luna'], groups: [group('g1', ['atlas', 'iskra']), group('g2')] }, team)

test('bez zapisu cały zespół jest na głównej liście', () => {
  for (const saved of [undefined, null, {}]) assert.deepEqual(arrange(saved, team), { pinned: [], main: team, groups: [] })
})

test('usunięci agenci znikają z układu, a nowi trafiają na koniec głównej listy', () => {
  const saved = { pinned: ['byte', 'stary'], main: ['atlas'], groups: [group('g1', ['dawny', 'luna'])] }
  assert.deepEqual(arrange(saved, team), { pinned: ['byte'], main: ['atlas', 'iskra'], groups: [group('g1', ['luna'])] })
})

test('szef nigdy nie trafia do układu, bo nie ma go w zespole', () => {
  const saved = { pinned: ['meldbot'], main: ['meldbot'], groups: [group('g1', ['meldbot'])] }
  assert.deepEqual(arrange(saved, team), { pinned: [], main: team, groups: [group('g1')] })
})

test('uszkodzony zapis nie psuje panelu ani nie gubi agentów', () => {
  for (const saved of [7, 'x', [], [1], { pinned: 3, main: {}, groups: 'x' }, { groups: [null, 5, { id: 'g1' }, group('', ['byte'])] }]) {
    assert.deepEqual(arrange(saved, team), { pinned: [], main: team, groups: [] })
  }
  // Powtórzony agent zostaje w pierwszym miejscu, a powtórzona albo zagnieżdżona grupa znika.
  const saved = {
    pinned: ['byte', 'byte'],
    main: ['byte', 'luna', { id: 'g3' }],
    groups: [group('g1', ['byte', 'atlas', group('g3', ['iskra'])]), group('g1', ['luna']), group('main', ['luna'])],
  }
  assert.deepEqual(arrange(saved, team), { pinned: ['byte'], main: ['luna', 'iskra'], groups: [group('g1', ['atlas'])] })
})

test('agent przechodzi w nowe miejsce i jest tylko w jednym', () => {
  assert.deepEqual(move(base, 'luna', 'pinned', 'byte').pinned, ['luna', 'byte'])
  const inGroup = move(base, 'byte', 'g1', 'iskra')
  assert.deepEqual([inGroup.pinned, inGroup.groups[0].agents], [[], ['atlas', 'byte', 'iskra']])
  assert.deepEqual(move(base, 'atlas', 'main').main, ['luna', 'atlas'])
  assert.deepEqual(move(base, 'atlas', 'g1').groups[0].agents, ['iskra', 'atlas'])
  assert.equal(placeOf(move(base, 'atlas', 'g2'), 'atlas'), 'g2')
})

test('niemożliwe przeniesienie nic nie zmienia', () => {
  assert.equal(move(base, 'byte', 'pinned', 'byte'), base)
  assert.equal(move(base, 'meldbot', 'pinned'), base)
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
  assert.deepEqual([added.main, added.groups[2]], [[], { id: 'g3', name: 'Nauka języków', agents: ['luna'] }])
  assert.equal(editGroup(base, 'g1', { collapsed: true }).groups[0].collapsed, true)
  assert.deepEqual(moveGroup(added, 'g3', 'g1').groups.map(({ id }) => id), ['g3', 'g1', 'g2'])
  const removed = removeGroup(base, 'g1')
  assert.deepEqual([removed.main, removed.groups.map(({ id }) => id)], [['luna', 'atlas', 'iskra'], ['g2']])
})
