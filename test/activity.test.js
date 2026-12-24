// What the area above the message field says the agents are doing.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createActions } from '../core/actions.js'
import { setLanguage } from '../src/i18n/index.ts'
import { activityOf, describeAction, elapsed, statusOf } from '../src/lib/activity.ts'

const action = (id, agent, more) => ({ id, agent, kind: 'command', detail: '', state: 'working', at: 1, ...more })
const waiting = action('w', 'meldbot', { kind: 'agent', target: 'byte' })
const nameOf = (id) => (id === 'luna' ? 'Luna' : '?')

const see = (turn) => activityOf({ accepted: true, tail: [], ...turn }, 'meldbot', nameOf)
const lines = (list) => list.map(({ agent, text }) => [agent, text])

test('the bar shows the task of whoever is at work instead of the one waiting for them', () => {
  const asked = { ...waiting, detail: 'Check the tests' }
  assert.deepEqual(lines(see({ actions: [asked] }).now), [['byte', 'Check the tests']])
  assert.deepEqual(lines(see({ actions: [asked, action('c', 'byte', { detail: 'npm test' })] }).now), [['byte', 'Check the tests']])
  assert.deepEqual(lines(see({ actions: [asked, action('c', 'byte')], doing: { byte: 'Running the tests' } }).now), [['byte', 'Running the tests']])
  assert.deepEqual(lines(see({ actions: [asked, action('w2', 'byte', { kind: 'agent', target: 'luna', detail: 'Fix the text' })] }).now), [['luna', 'Fix the text']])
  assert.deepEqual(lines(see({}).now), [['meldbot', 'Thinking']])
})

test('finished tasks stay in the bar, and technical details do not get there', () => {
  const tasks = [{ agent: 'meldbot', text: 'Reading the report', at: 1 }, { agent: 'meldbot', text: 'Comparing prices', at: 4 }]
  const actions = [
    action('c', 'meldbot', { state: 'done', detail: 'rm -rf dist', at: 2 }),
    action('x', 'meldbot', { kind: 'teleport', state: 'failed', detail: 'secret_tool', at: 2 }),
    action('f', 'meldbot', { kind: 'files', state: 'done', detail: 'prices.pdf', at: 3 }),
    action('n', 'meldbot', { detail: 'ls', at: 5 }),
  ]
  const { now, past } = see({ tasks, actions, doing: { meldbot: 'Comparing prices' } })
  assert.deepEqual(now, [{ id: 'meldbot', agent: 'meldbot', text: 'Comparing prices', at: 4, browser: false }])
  assert.deepEqual(past.map(({ text, detail }) => [text, detail]), [['Reading the report', undefined], ['Worked with files', 'prices.pdf']])
  assert.deepEqual(lines(see({ tasks, doing: {} }).past), [['meldbot', 'Reading the report'], ['meldbot', 'Comparing prices']])
})

test('the reply counts as being written only when the last agent message is real reply text', () => {
  const writing = (...tail) => statusOf({ accepted: true, tail }, 'meldbot', nameOf) === 'Writing the reply'
  const says = (more) => ({ role: 'assistant', text: 'Hi', ...more })
  assert.equal(writing(says()), true)
  assert.equal(writing(says(), { role: 'user', text: 'Also this' }), true, 'a follow-up does not hide it')
  assert.equal(writing(says({ step: true })), false)
  assert.equal(writing(says({ team: [] })), false)
  assert.equal(writing(says(), says({ text: '' })), false)
  assert.equal(writing({ role: 'user', text: 'Hi' }), false)
})

test('there is always a status beside the dots, and the words of the agent come first', () => {
  const status = (turn) => statusOf({ accepted: true, tail: [], ...turn }, 'meldbot', nameOf)
  const asking = action('w', 'meldbot', { kind: 'agent', target: 'luna' })
  assert.equal(status({}), 'Thinking')
  assert.equal(status({ doing: { luna: 'Reading' }, actions: [action('c', 'luna')] }), 'Thinking', 'another agent does not speak for this one')
  assert.equal(status({ actions: [action('c', 'meldbot', { state: 'done' })] }), 'Thinking')
  assert.equal(status({ actions: [asking, action('c', 'luna')] }), 'Waiting for Luna')
  assert.equal(status({ actions: [action('c', 'meldbot'), action('s', 'meldbot', { kind: 'search' })] }), 'Searching the web')
  assert.equal(status({ tail: [{ role: 'assistant', text: 'Hi' }] }), 'Writing the reply')
  assert.equal(status({ doing: { meldbot: 'Comparing sources' }, actions: [asking] }), 'Comparing sources')
})

test('an action is described by its kind and state, and an unknown kind looks like a tool', (t) => {
  t.after(() => setLanguage('en'))
  const told = (more) => describeAction(action('a', 'byte', more), nameOf)
  const asked = { kind: 'agent', target: 'luna' }
  assert.deepEqual(told(asked), { icon: 'agent', text: 'Waiting for Luna' })
  assert.equal(told({ ...asked, state: 'done' }).text, 'Luna replied')
  assert.equal(told({ ...asked, state: 'failed' }).text, 'Luna did not reply')
  assert.equal(told({ state: 'failed' }).text, 'Ran a command', 'without a text of its own for a failure')
  assert.deepEqual(told({ kind: 'teleport' }), { icon: 'tool', text: 'Working on it' })
  assert.equal(told({ kind: 'teleport', state: 'done' }).text, 'Used a tool')

  setLanguage('pl')
  assert.equal(told(asked).text, 'Czeka na: Luna')
  assert.equal(told({ ...asked, state: 'failed' }).text, 'Luna: brak odpowiedzi')
  assert.equal(told({ kind: 'teleport' }).text, 'Pracuje nad tym')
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
