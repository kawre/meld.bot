import assert from 'node:assert/strict'
import { test } from 'node:test'
import { devices, post, space, taskOf, until } from './flow-space.js'

const main = (...ids) => `from meldbot import *\n${ids.map((id) => `${id} = agent("${id}", "do it")\n`).join('')}`
const BLANK = main()

test('a new workflow and a move show at once, saved code reaches other devices, and what is refused disappears', async (t) => {
  const server = space(t)()
  const { net, device } = devices(t, server)
  const [a, b] = [await device(), await device()]
  assert.equal(a.read().status.workflows, true)
  net.slow = 20
  const made = a.createWorkflow('w', 'News')
  assert.equal(a.read().workflows[0].name, 'News')
  const written = a.writeWorkflow('w', { 'main.py': main('a', 'b') }, { 'main.py': BLANK })
  await Promise.all([made, written])
  const moved = a.editWorkflow('w', [{ op: 'move', id: 'b', x: 800, y: 80 }])
  assert.equal(a.read().workflows[0].steps[2].x, 800)
  await moved
  await until(() => b.read().workflows[0]?.rev === 6 && a.read().edits.w?.length === 6)
  assert.deepEqual(b.read().workflows, a.read().workflows)
  assert.deepEqual(b.read().edits.w.map(({ rev, by, op }) => [rev, by, op.op]), [[1, 'user', 'write'], [2, 'user', 'add'], [3, 'user', 'link'], [4, 'user', 'add'], [5, 'user', 'link'], [6, 'user', 'move']])
  await assert.rejects(b.writeWorkflow('w', { 'main.py': main('c') }, { 'main.py': BLANK }), { code: 'conflict' })
  await assert.rejects(b.writeWorkflow('w', { 'main.py': null }, {}), /cannot be removed/)
  await assert.rejects(a.editWorkflow('w', [{ op: 'remove', id: 'a' }]), /changed in their code now/)
  await until(() => a.read().workflows[0].steps.length === 3)
  net.api = null
  const lost = a.editWorkflow('w', [{ op: 'rename', name: 'Lost' }])
  const kept = a.removeWorkflow('w')
  assert.equal(a.read().workflows.length, 0)
  await Promise.all([assert.rejects(lost), assert.rejects(kept)])
  assert.equal(a.read().workflows[0].name, 'News')
  net.api = server.api
  await until(() => a.read().online)
  await a.removeWorkflow('w')
  await until(() => b.read().workflows.length === 0 && b.read().edits.w === undefined)
})

test('two devices moving steps at once keep both changes, and nobody can pretend to be an agent', async (t) => {
  const server = space(t)()
  const { net, device } = devices(t, server)
  const [a, b] = [await device(), await device()]
  await a.createWorkflow('w', 'News')
  await a.writeWorkflow('w', { 'main.py': main('a', 'b') }, {})
  await until(() => b.read().workflows[0]?.rev === 5)
  net.slow = 10
  const move = (mirror, id, y) => mirror.editWorkflow('w', [{ op: 'move', id, x: 400, y }])
  await Promise.all([move(a, 'a', 80), move(b, 'b', 160), move(a, 'a', 240), move(b, 'b', 320)])
  await until(() => a.read().workflows[0].rev === 9 && b.read().workflows[0].rev === 9)
  assert.deepEqual(a.read().workflows[0].steps.map(({ y }) => y), [0, 240, 320])
  assert.deepEqual(a.read().workflows, b.read().workflows)
  const edit = (rev, ops) => post(server.api, 'workflow-edit', { id: 'w', rev, ops, by: 'meldbot' })
  assert.equal((await edit(1, [{ op: 'rename', name: 'X' }])).status, 409)
  assert.equal((await edit(9, [])).status, 400)
  await edit(9, [{ op: 'rename', name: 'X' }])
  await post(server.api, 'workflow-write', { id: 'w', files: { 'main.py': main('a') }, by: 'meldbot' })
  await until(() => a.read().workflows[0].steps.length === 2)
  assert.ok(a.read().edits.w.every(({ by }) => by === 'user'))
})

test('a run is followed, answered and stopped from any device', async (t) => {
  const server = space(t)(async (request) => (taskOf(request) === 'b' ? new Promise(() => {}) : 'ok'))
  const { net, device } = devices(t, server)
  const [a, b] = [await device(), await device()]
  await a.createWorkflow('w', 'News')
  await a.writeWorkflow('w', { 'main.py': `from meldbot import *\nq = ask("q", "Which?")\nb = agent("b", "do b")\n` }, {})
  net.slow = 10
  const started = a.runWorkflow('w', 'r', 'Hi')
  await until(() => a.read().runs.length === 1)
  await started
  await until(() => b.read().runs[0]?.steps.q.state === 'asking')
  const answered = b.answerStep('r', 'q', 'Calm')
  assert.equal(b.read().runs[0].steps.q.text, 'Calm')
  await answered
  await until(() => a.read().runs[0].steps.b.state === 'working')
  await assert.rejects(a.answerStep('r', 'q', 'Loud'), { code: 'conflict' })
  assert.equal(a.read().runs[0].steps.q.text, 'Calm')
  const stopped = a.stopRun('r')
  assert.equal(a.read().runs[0].state, 'stopped')
  await stopped
  await until(() => b.read().runs[0].state === 'stopped')
  // A device that connects later gets it all at once.
  const late = await device()
  assert.deepEqual([late.read().runs.length, late.read().workflows.length, late.read().edits], [1, 1, {}])
  await assert.rejects(a.runWorkflow('nope', 'r3', ''), { code: 'not-found' })
})
