// What the area above the message field says the agents are doing.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createActions } from '../core/actions.js'
import { setLanguage } from '../src/i18n/index.ts'
import { activityOf, describeAction, elapsed } from '../src/lib/activity.ts'

const action = (id, agent, more) => ({ id, agent, kind: 'command', detail: '', state: 'working', at: 1, ...more })
const waiting = action('w', 'meldbot', { kind: 'agent', target: 'byte' })
const ids = (list) => list.map(({ id }) => id)
const nameOf = (id) => (id === 'luna' ? 'Luna' : '?')

test('waiting for an agent is not shown while that agent is visibly working', () => {
  const busy = activityOf({ tail: [], actions: [waiting, action('c', 'byte')] })
  assert.deepEqual([ids(busy.now), ids(busy.past)], [['c'], []])
  const between = activityOf({ tail: [], actions: [waiting, action('c', 'byte', { state: 'done' }), action('o', 'luna')] })
  assert.deepEqual([ids(between.now), ids(between.past)], [['w', 'o'], ['c']])
  assert.deepEqual(activityOf({ tail: [] }), { now: [], past: [], writing: false })
})

test('an agent takes the place of the line that waited for it', () => {
  const second = action('w2', 'meldbot', { kind: 'agent', target: 'luna' })
  const { now } = activityOf({ tail: [], actions: [waiting, second, action('l', 'luna'), action('b', 'byte')] })
  assert.deepEqual(ids(now), ['b', 'l'])
  assert.deepEqual(ids(activityOf({ tail: [], actions: [waiting, second, action('b', 'byte')] }).now), ['b', 'w2'])
})

test('the reply counts as being written only when the last agent message is real reply text', () => {
  const writing = (...tail) => activityOf({ tail }).writing
  const says = (more) => ({ role: 'assistant', text: 'Hi', ...more })
  assert.equal(writing(says()), true)
  assert.equal(writing(says(), { role: 'user', text: 'Also this' }), true, 'a follow-up does not hide it')
  assert.equal(writing(says({ step: true })), false)
  assert.equal(writing(says({ team: [] })), false)
  assert.equal(writing(says(), says({ text: '' })), false)
  assert.equal(writing({ role: 'user', text: 'Hi' }), false)
})

test('an action is described by its kind and state, and an unknown kind looks like a tool', (t) => {
  t.after(() => setLanguage('en'))
  const told = (more) => describeAction(action('a', 'byte', more), nameOf)
  const asked = { kind: 'agent', target: 'luna' }
  assert.deepEqual(told(asked), { icon: 'agent', text: 'Waiting for Luna' })
  assert.equal(told({ ...asked, state: 'done' }).text, 'Luna replied')
  assert.equal(told({ ...asked, state: 'failed' }).text, 'Luna did not reply')
  assert.equal(told({ state: 'failed' }).text, 'Ran a command', 'without a text of its own for a failure')
  assert.deepEqual(told({ kind: 'teleport' }), { icon: 'tool', text: 'Using a tool' })
  assert.equal(told({ kind: 'teleport', state: 'done' }).text, 'Used a tool')

  setLanguage('pl')
  assert.equal(told(asked).text, 'Czeka na: Luna')
  assert.equal(told({ ...asked, state: 'failed' }).text, 'Luna: brak odpowiedzi')
  assert.equal(told({ kind: 'teleport' }).text, 'U\u017cywa narz\u0119dzia')
})

test('the time of waiting is written as minutes and seconds', () => {
  assert.equal(elapsed(0, 7999), '0:07')
  assert.equal(elapsed(1000, 751_000), '12:30')
  assert.equal(elapsed(5000, 0), '0:00', "a device's clock can be behind the server's")
})

function record() {
  let all = []
  let time = 0
  const report = createActions((next) => (all = next), () => ++time)
  return { report, all: () => all }
}

test('changes of one action are merged, and an empty detail keeps the earlier one', () => {
  const { report, all } = record()
  report({ id: '1', agent: 'byte', kind: 'command', detail: 'ls', state: 'working' })
  report({ id: '1', agent: 'byte', detail: '', state: 'done' })
  report({ id: 'unknown', agent: 'byte', state: 'done' })
  assert.deepEqual(all(), [{ id: '1', agent: 'byte', kind: 'command', detail: 'ls', state: 'done', at: 1 }])
  report({ id: '1', agent: 'byte', detail: 'ls -l', state: 'done' })
  assert.equal(all()[0].detail, 'ls -l')
})

test('when the agent being waited for finishes, whatever it was still doing ends the same way', () => {
  const { report, all } = record()
  report({ id: 'w', agent: 'meldbot', kind: 'agent', target: 'byte', state: 'working' })
  report({ id: 'a', agent: 'byte', kind: 'command', state: 'working' })
  report({ id: 'b', agent: 'byte', kind: 'search', state: 'done' })
  report({ id: 'c', agent: 'luna', kind: 'search', state: 'working' })
  report({ id: 'w', agent: 'meldbot', state: 'failed' })
  assert.deepEqual(all().map(({ id, state }) => [id, state]), [['w', 'failed'], ['a', 'failed'], ['b', 'done'], ['c', 'working']])
})

test('only the latest 60 actions are kept', () => {
  const { report, all } = record()
  for (let i = 1; i <= 75; i++) report({ id: `${i}`, agent: 'byte', kind: 'tool', state: 'done' })
  assert.deepEqual([all().length, all()[0].id, all().at(-1).id], [60, '16', '75'])
  const long = record()
  long.report({ id: 'long', agent: 'luna', kind: 'command', state: 'working' })
  for (let i = 1; i <= 75; i++) long.report({ id: `${i}`, agent: 'byte', kind: 'tool', state: 'done' })
  assert.deepEqual([long.all().length, long.all()[0].id], [60, 'long'], 'what is still going on stays')
})
