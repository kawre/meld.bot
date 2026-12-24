import assert from 'node:assert/strict'
import test from 'node:test'
import { waiting } from '../mobile/src/flow.ts'
import { inLine } from '../src/lib/schedules.ts'

test('only live workflow questions mark the phone navigation', () => {
  const steps = { ask: { state: 'asking' } }
  assert.equal(waiting({ state: 'working', steps }), true)
  assert.equal(waiting({ state: 'stopped', steps }), false)
  assert.equal(waiting({ state: 'working', steps: { ask: { state: 'done' } } }), false)
})

test('a run nobody works on yet waits in line', () => {
  assert.equal(inLine({ state: 'working', steps: { a: { state: 'waiting' } } }), true)
  assert.equal(inLine({ state: 'working', steps: { a: { state: 'done' }, b: { state: 'working' } } }), false)
  assert.equal(inLine({ state: 'done', steps: { a: { state: 'done' } } }), false)
})
