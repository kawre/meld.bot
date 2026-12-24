import assert from 'node:assert/strict'
import test from 'node:test'
import { applyOps, newWorkflow, problems } from '../core/flow.js'
import { append, destinations, toggleLink, waiting } from '../mobile/src/flow.ts'

const fresh = () => newWorkflow({ id: 'phone', name: 'Phone', now: 1 })
const add = (flow, id, kind, after, when) => applyOps(flow, append(flow, { id, kind, title: id, text: id }, after, when))

test('phone steps work on the desktop board and cannot link back to an ancestor', () => {
  const task = add(fresh(), 'draft', 'agent', 'start')
  const check = add(task, 'review', 'check', 'draft')
  const flow = add(add(check, 'finish', 'end', 'review', 'yes'), 'ask', 'ask', 'review', 'no')
  assert.deepEqual(problems(flow), [])
  assert.deepEqual(destinations(flow, 'review').map(s => s.id), ['finish', 'ask'])
  assert.equal(new Set(flow.steps.map(s => [s.x, s.y].join())).size, flow.steps.length)
  assert.equal(flow.chat, 'flow-phone')
  assert.equal(flow.steps[1].agent, 'meldbot')
})

test('reassigning or removing one check exit preserves the other even for a common destination', () => {
  const base = add(add(fresh(), 'review', 'check', 'start'), 'result', 'end', 'review', 'yes')
  const no = { from: 'review', to: 'result', when: 'no' }
  const both = applyOps(base, toggleLink(base, no))
  assert.deepEqual(applyOps(both, toggleLink(both, no)).links, base.links)
  const changed = add(both, 'ask', 'ask', 'review', 'no')
  assert.deepEqual(changed.links.slice(-2), [{ ...no, when: 'yes' }, { ...no, to: 'ask' }])
})

test('only live workflow questions mark the phone navigation', () => {
  const steps = { ask: { state: 'asking' } }
  assert.equal(waiting({ state: 'working', steps }), true)
  assert.equal(waiting({ state: 'stopped', steps }), false)
  assert.equal(waiting({ state: 'working', steps: { ask: { state: 'done' } } }), false)
})
