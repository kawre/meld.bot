import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shownAsk } from '../src/lib/asks.ts'

const asks = (...ids) => ids.map((id) => ({ id }))

test('the oldest request is shown until the user picks another', () => {
  assert.equal(shownAsk(asks('a', 'b', 'c')), 0)
  assert.equal(shownAsk([]), 0)
})

test('the picked request stays shown when others are answered or arrive', () => {
  const picked = { id: 'b', index: 1 }
  assert.equal(shownAsk(asks('a', 'b', 'c'), picked), 1)
  assert.equal(shownAsk(asks('b', 'c'), picked), 0)
  assert.equal(shownAsk(asks('a', 'b', 'c', 'd'), picked), 1)
})

test('after the shown request is answered, the one in its place follows', () => {
  assert.equal(shownAsk(asks('a', 'c'), { id: 'b', index: 1 }), 1)
  assert.equal(shownAsk(asks('a', 'b'), { id: 'c', index: 2 }), 1)
  assert.equal(shownAsk([], { id: 'a', index: 0 }), 0)
})
