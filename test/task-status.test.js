import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ASK_STATUS, readStatus } from '../core/task-status.js'
import { backgroundOf, noticeIcon } from '../src/lib/background.ts'

test('the status line is taken off a message, and anything else is left as it is', () => {
  for (const [line, status] of [['Task status: testing', 'testing'], ['task status: Waiting for CI.', 'waiting_ci'], ['**Task status:** done', 'done'], ['`Task status: waiting for user`', 'waiting_user']]) {
    assert.deepEqual(readStatus(`Ran it.\n\n${line}\n`), { text: 'Ran it.', status })
  }
  assert.deepEqual(readStatus('Task status: implementing'), { text: '', status: 'implementing' })
  for (const text of ['Task status: thinking', 'The task status: done', 'Task status: done\nAnd one more thing.', 'Nothing.']) assert.deepEqual(readStatus(text), { text })
  assert.match(ASK_STATUS, /investigating, implementing, testing, waiting for CI, waiting for user, done, failed/)
})

test('a task shows its status with an icon, and just works without one', () => {
  const task = { id: 'a', chat: 'c', number: 1, title: 'Fix', program: 'T3 Code', waiting: false }
  const shown = (more) => backgroundOf([], [], {}, [{ ...task, ...more }], 'c').map(({ progress, icon, state }) => [progress, icon, state])[0]
  assert.deepEqual(shown({}), ['Working', undefined, 'working'])
  assert.deepEqual(shown({ status: 'testing' }), ['Testing', 'run', 'working'])
  assert.deepEqual(shown({ status: 'waiting_user' }), ['Waits for you', 'question', 'asking'])
  assert.deepEqual(shown({ status: 'testing', waiting: true }), ['Waits for you', 'question', 'asking'])
  assert.deepEqual(['Task finished: x', 'Task did not finish: x', 'Task has a question: x', 'News from the task: x'].map((text) => noticeIcon({ by: 'background', text })), ['check', 'warning', 'question', 'info'])
})
