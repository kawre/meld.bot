import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NEWS } from '../core/background.js'
import { EDITOR } from '../core/flow.js'
import { setLanguage } from '../src/i18n/index.ts'
import { tasksOf, traceTasks, useChatTasks } from '../src/lib/chatTasks.ts'

const reference = (number, title, more) => ({ number, title, program: 'T3 Code', kind: 't3code', project: 'shop', model: 'codex/gpt', chats: ['c'], state: 'done', ...more })
const references = [reference(1, 'Old: task'), reference(3, 'Fix login'), reference(4, 'Add tests', { state: 'failed' }), reference(9, 'Elsewhere', { chats: ['d'] })]
const workflows = [{ id: 'f', name: 'Daily report', chat: 'flow-f', steps: [] }, { id: 'g', name: 'Unused', chat: 'flow-g', steps: [] }]
const known = { chat: 'c', references, workflows }

let count = 0
const message = (role, text, more) => ({ id: `m${++count}`, role, text, ...more })
const user = (text, more) => message('user', text, more)
const agent = (text, more) => message('assistant', text, more)
const notice = (text, by = NEWS) => user(text, { by })
const did = (kind, detail, result) => agent('', { deeds: [{ id: 'd', agent: 'meldbot', kind, detail, result, state: 'done', at: 1 }] })
const kept = (messages, id) => {
  const found = traceTasks(messages, known).get(id)?.messages ?? new Set()
  return messages.flatMap((one, at) => (found.has(one.id) ? [at] : []))
}

test('a question that led to a task stays with the whole reply, and other talk is left out', () => {
  const messages = [
    user('What is the weather?'), agent('Sunny.'),
    user('Login is broken'), agent('On it.', { step: true }), did('start_task', 'shop: Fix login', 'The task has started. It is #3 "Fix login", and the user sees this number.'), agent('Handed out.'),
    user('Thanks, and a recipe?'), agent('Pancakes.'),
    user('Correct it'), did('message_task', '#3: make it blue', 'The message was sent to #3 "Fix login".'), agent('Sent.'),
  ]
  assert.deepEqual(kept(messages, 'task-3'), [2, 3, 4, 5, 8, 9, 10])
})

test('news of a task keeps the reply to it, and news of another one only the words about this one', () => {
  const messages = [notice('Task finished: #3 Fix login'), agent('It works now.'), agent('', { files: [] }), notice('Task did not finish: #4 Add tests'), agent('Tests failed.'), agent('But #3 is still fine.'), user('ok')]
  assert.deepEqual(kept(messages, 'task-3'), [0, 1, 2, 5])
  assert.deepEqual(kept(messages, 'task-4'), [3, 4, 5])
})

test('a mention counts as in the chat, so a pull request with the same number does not', () => {
  const messages = [user('How is #3?'), agent('Going well.'), user('Merge PR #3'), agent('No.'), user('And task #9?'), agent('Done.')]
  assert.deepEqual(kept(messages, 'task-3'), [0, 1])
  assert.deepEqual(kept(messages, 'task-9'), [4, 5])
})

test('older news and actions without a number are found by the title', () => {
  assert.deepEqual(kept([notice('Task finished: Fix login'), agent('Done.')], 'task-3'), [0, 1])
  assert.deepEqual(kept([user('x'), did('start_task', 'shop: Fix login')], 'task-3'), [0, 1])
  assert.deepEqual(kept([user('x'), did('read_task', '3')], 'task-3'), [0, 1])
  assert.deepEqual(kept([user('x'), did('message_task', 'Old: task: go on')], 'task-1'), [0, 1])
  assert.deepEqual(kept([user('x'), did('stop_task', 'Elsewhere'), did('command', '#3')], 'task-9'), [])
})

test('a workflow keeps what started, changed and ended it', () => {
  const messages = [
    user('Run it'), did('workflow', 'daily_report'), agent('Running.'),
    notice('Workflow finished: Daily report', EDITOR), agent('Here it is.'),
    user('Change it'), did('request_workflow_edit', 'Daily report: shorter'), user('Bye'), agent('Bye.'),
  ]
  assert.deepEqual(kept(messages, 'workflow-f'), [0, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(kept(messages, 'workflow-g'), [])
})

test('the list has what is going on first, then the latest, with the state of each', (t) => {
  t.after(() => setLanguage('en'))
  const messages = [notice('Task finished: #1 Old: task'), notice('Task did not finish: #4 Add tests'), notice('Workflow did not finish: Daily report', EDITOR), user('Fix #3')]
  const shared = { workflows, references, runs: [], jobs: [], turns: {}, tasks: [{ id: 'x', chat: 'c', number: 3, title: 'Fix login', program: 'T3 Code', waiting: false, status: 'testing' }] }
  const list = () => tasksOf(shared, 'c', traceTasks(messages, known)).filter(({ own }) => own).map(({ name, progress, going, state }) => [name, progress, going, state])
  assert.deepEqual(list(), [
    ['#3 Fix login', 'Testing', true, 'working'],
    ['Daily report', 'Did not work', false, 'failed'],
    ['#4 Add tests', 'Did not work', false, 'failed'],
    ['#1 Old: task', 'Done', false, 'done'],
  ])
  setLanguage('pl')
  assert.deepEqual(list()[1].slice(0, 2), ['Daily report', 'Nie udało się'])
})

test('a running workflow is on the list before it says anything', () => {
  const shared = { workflows, references: [], runs: [{ id: 'r', workflow: 'g', state: 'working', steps: {} }], jobs: [{ chat: 'c', workflow: 'g', run: 'r' }], turns: {}, tasks: [] }
  assert.deepEqual(tasksOf(shared, 'c', new Map()).map(({ id, going }) => [id, going]), [['workflow-g', true]])
})

test('the chosen task brings its messages, also from the reply in progress and from the start of a long chat', () => {
  const old = [user('Fix #3'), agent('Sure.')]
  const chat = { id: 'c', title: '', updatedAt: 0, messages: [...old, ...Array.from({ length: 300 }, () => user('Other')), user('And #3?')] }
  const turn = { accepted: true, tail: [agent('Looking')] }
  const shared = { workflows, references, runs: [], jobs: [], turns: {}, tasks: [] }
  const read = (...input) => {
    let result
    const Probe = () => {
      result = useChatTasks(...input)
      return null
    }
    renderToStaticMarkup(createElement(Probe))
    return result
  }
  const { focused, messages, list } = read(shared, chat, turn, 'task-3', false)
  assert.equal(focused.name, '#3 Fix login')
  assert.equal(focused.model, 'gpt')
  assert.deepEqual([...messages], [old[0].id, old[1].id, chat.messages.at(-1).id, turn.tail[0].id])
  assert.equal(list.length, 3)
  assert.deepEqual([...read(shared, chat, turn, 'task-9', false).messages], [])
  assert.equal(read(shared, chat, turn, 'task-77', true).focused, undefined)
  assert.deepEqual(read(shared, chat, turn, undefined, false).list, [])
  assert.deepEqual(read(shared, null, undefined, 'task-3', true).list, [])
})

test('large histories inspect turn boundaries linearly and index repeated mentions once per turn', () => {
  let reads = 0
  const messages = Array.from({ length: 20_000 }, (_, i) => ({
    id: String(i),
    get role() {
      reads++
      return i % 2 ? 'assistant' : 'user'
    },
    text: i % 4 < 2 ? '#3' : 'Other',
  }))
  const trace = traceTasks(messages, known).get('task-3')
  assert.equal(trace.messages.size, 10_000)
  assert.equal(trace.last, 19_997)
  assert.ok(reads < messages.length * 4)
})
