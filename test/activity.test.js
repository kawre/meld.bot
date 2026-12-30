// What is said beside the dots of an agent at work, and above the message field about work in the background.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createActions } from '../core/actions.js'
import { NEWS } from '../core/background.js'
import { setLanguage } from '../src/i18n/index.ts'
import { describeAction, statusOf } from '../src/lib/activity.ts'
import { backgroundOf, isNotice, noticeIcon, summaryOf, toolsOf } from '../src/lib/background.ts'

const action = (id, agent, more) => ({ id, agent, kind: 'command', detail: '', state: 'working', at: 1, ...more })
const nameOf = (id) => (id === 'luna' ? 'Luna' : '?')

test('there is always a status beside the dots, and the words of the agent come first', () => {
  const status = (turn) => statusOf({ accepted: true, tail: [], ...turn }, 'meldbot', nameOf)
  const asking = action('w', 'meldbot', { kind: 'agent', target: 'luna' })
  assert.equal(status({}), 'Thinking')
  assert.equal(status({ doing: { luna: 'Reading' }, actions: [action('c', 'luna')] }), 'Thinking', 'another agent does not speak for this one')
  assert.equal(status({ actions: [action('c', 'meldbot', { state: 'done' })] }), 'Thinking')
  assert.equal(status({ actions: [asking, action('c', 'luna')] }), 'Waiting for Luna')
  assert.equal(status({ actions: [action('c', 'meldbot'), action('s', 'meldbot', { kind: 'search' })] }), 'Searching the web')
  assert.equal(status({ writing: true }), 'Writing the reply')
  assert.equal(status({ tail: [{ role: 'assistant', text: 'Hi' }] }), 'Thinking', 'a message in the chat is already whole')
  assert.equal(status({ writing: true, actions: [action('c', 'meldbot')] }), 'Working on the computer')
  assert.equal(status({ doing: { meldbot: 'Comparing sources' }, actions: [asking] }), 'Comparing sources')
})

test('an action is described by its kind, and an unknown kind looks like a tool', (t) => {
  t.after(() => setLanguage('en'))
  const told = (kind, target) => describeAction({ kind, target }, nameOf)
  assert.equal(told('agent', 'luna'), 'Waiting for Luna')
  assert.equal(told('teleport'), 'Working on it')
  setLanguage('pl')
  assert.equal(told('agent', 'luna'), 'Czeka na: Luna')
  assert.equal(told('teleport'), 'Pracuje nad tym')
})

test('a workflow the editor is working on shows as background work, and its news as a notice', () => {
  const flows = [{ id: 'f', name: 'Report', chat: 'flow-f', steps: [] }, { id: 'g', name: 'Other', chat: 'flow-g', steps: [] }]
  const turns = { 'flow-f': { accepted: true, tail: [], doing: { editor: 'Looking for sources' } }, c: { accepted: true, tail: [] } }
  assert.deepEqual(backgroundOf(flows, [], turns, [], 'c', [{ chat: 'c', workflow: 'f' }]), [{ id: 'flow-f', workflow: 'f', name: 'Report', step: 'Looking for sources', progress: 'Being built', state: 'working' }])
  assert.deepEqual(backgroundOf(flows, [], turns, [], 'd', [{ chat: 'c', workflow: 'f' }]), [])
  assert.deepEqual(backgroundOf(flows, [], turns, [], 'c'), [])
  assert.deepEqual([{ role: 'user', by: 'editor' }, { role: 'user', by: 'byte' }, { role: 'user' }].map(isNotice), [true, false, false])
})

test('news about tasks in other programs is a notice too, and not a message of the user', () => {
  assert.equal(isNotice({ role: 'user', by: NEWS, text: 'Task finished: Login' }), true)
  assert.equal(isNotice({ role: 'user', text: 'Task finished: Login' }), false)
  assert.deepEqual([{ by: 'editor', text: 'Task finished: x' }, { by: NEWS, text: 'x' }].map(noticeIcon), ['workflow', 'info'])
})

test('a task in another program shows only in the chat that started it', () => {
  const tasks = [{ id: '1', chat: 'c', number: 3, title: 'Fix login', program: 'T3 Code', waiting: false }, { id: '2', chat: 'c', title: 'Add tests', program: 'T3 Code', waiting: true }, { id: '3', chat: 'd', title: 'Other', program: 'T3 Code', waiting: false }]
  assert.deepEqual(backgroundOf([], [], {}, tasks, 'c'), [
    { id: '1', number: 3, name: '#3 Fix login', step: 'T3 Code', progress: 'Working', state: 'working' },
    { id: '2', name: 'Add tests', step: 'T3 Code', progress: 'Waits for you', state: 'asking', icon: 'question' },
  ])
  assert.deepEqual(backgroundOf([], [], {}, tasks), [])
})

test('folded background work says how many tasks are in each state, with what needs the user first', (t) => {
  t.after(() => setLanguage('en'))
  const statuses = ['testing', 'done', 'waiting_ci', 'failed', undefined, 'investigating', 'waiting_user']
  const tasks = statuses.map((status, at) => ({ id: `${at}`, chat: 'c', title: 'x', program: 'T3 Code', waiting: false, status }))
  const flows = [{ id: 'f', name: 'Report', steps: [{ id: 's', title: 'Start' }] }]
  const queued = [{ id: 'r', workflow: 'f', state: 'working', steps: { s: { state: 'waiting' } } }]
  const all = backgroundOf(flows, queued, {}, tasks, 'c', [{ chat: 'c', workflow: 'f', run: 'r' }])
  const said = () => summaryOf(all).map(({ text }) => text)
  assert.deepEqual(said(), ['Waits for you: 1', 'In progress: 3', 'Waiting: 2', 'Done: 1', 'Did not work: 1'])
  setLanguage('pl')
  assert.deepEqual(said(), ['Czeka na Ciebie: 1', 'W toku: 3', 'Czeka: 2', 'Gotowe: 1', 'Nie udało się: 1'])
  assert.deepEqual(summaryOf([]), [])
})

test('background work names each program and workflows once', () => {
  const task = (id, program, kind) => ({ id, chat: 'c', title: id, program, waiting: false, ...(kind && { kind }) })
  const flows = [{ id: 'f', name: 'Report', steps: [{ id: 's', title: 'Start' }] }]
  const runs = [{ id: 'r', workflow: 'f', state: 'working', steps: { s: { state: 'working' } } }]
  const all = backgroundOf(flows, runs, {}, [task('1', 'T3 Code', 't3code'), task('2', 'T3 Code', 't3code'), task('3', 'Other')], 'c', [{ chat: 'c', workflow: 'f', run: 'r' }])
  assert.deepEqual(toolsOf(all).map(({ workflow, kind, name }) => [workflow, kind, name]), [[undefined, 't3code', 'T3 Code'], [undefined, undefined, 'Other'], ['f', undefined, 'Workflow']])
  assert.deepEqual(toolsOf([]), [])
})

test('only workflows still running show as background work, with the step they are on', () => {
  const steps = [{ id: 's', title: 'Start' }, { id: 'a', title: 'Collect invoices' }, { id: 'b', title: 'Pick a month' }]
  const flows = [{ id: 'f', name: 'Monthly report', steps }]
  const run = (id, states, more) => ({ id, workflow: 'f', state: 'working', steps: Object.fromEntries(steps.map((step, at) => [step.id, { state: states[at] }])), ...more })
  const all = [
    run('1', ['done', 'working', 'waiting']),
    run('2', ['done', 'working', 'asking']),
    run('3', ['done', 'done', 'done'], { state: 'done' }),
    run('4', ['done', 'working', 'waiting'], { workflow: 'removed' }),
  ]
  const jobs = [...all.map(({ id, workflow }) => ({ chat: 'c', workflow, run: id })), { chat: 'd', workflow: 'f', run: '5' }]
  all.push(run('5', ['working', 'waiting', 'waiting']), run('6', ['working', 'waiting', 'waiting'], { by: 'user' }))
  const shown = (chat) => backgroundOf(flows, all, {}, [], chat, jobs)
  assert.deepEqual(shown('c'), [
    { id: '1', workflow: 'f', name: 'Monthly report', step: 'Collect invoices', progress: '1 of 3', state: 'working' },
    { id: '2', workflow: 'f', name: 'Monthly report', step: 'Pick a month', progress: 'Waits for you', state: 'asking' },
  ])
  assert.deepEqual(['d', 'e', undefined].map((chat) => shown(chat).map(({ id }) => id)), [['5'], [], []])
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
