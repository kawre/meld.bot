import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { asksOf, flowAsks, shownAsk, unledAsks, waitingElsewhere } from '../src/lib/asks.ts'
import { backgroundOf } from '../src/lib/background.ts'
import { add, devices, link, reply, space, until } from './flow-space.js'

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

const idsOf = (list) => list.map(({ id }) => id)
const flows = [{ id: 'w', name: 'News', chat: 'flow-w' }, { id: 'v', name: 'Mail', chat: 'flow-v' }]
const pending = [
  { id: 'meldbot', chat: 'b' },
  { id: 'meldbot', chat: 'l' },
  { id: 'step', chat: 'flow-w', run: 'r' },
  { id: 'edit', chat: 'flow-v' },
  { id: 'board', chat: 'flow-v', run: 'own' },
]
const jobs = [{ chat: 'b', workflow: 'w', run: 'r' }, { chat: 'l', workflow: 'v' }]

test('a request shows only in its chat and in the chat that handed the workflow over', () => {
  const shown = (chat) => idsOf(asksOf(pending, jobs, chat))
  assert.deepEqual(shown('b'), ['meldbot', 'step'])
  assert.deepEqual(shown('l'), ['meldbot', 'edit'])
  assert.deepEqual(shown('flow-w'), ['step'])
  assert.deepEqual(shown('flow-v'), ['edit', 'board'])
  assert.deepEqual([shown('other'), shown(null), shown(undefined)], [[], [], []])
})

test('a request from an older server, which does not name its chat, stays reachable everywhere', () => {
  const old = [{ id: 'old' }]
  assert.deepEqual([asksOf(old, [], 'b'), asksOf(old, [], null), flowAsks(old, flows), unledAsks(old, [], flows)], [old, old, old, old])
  assert.equal(waitingElsewhere(old, [], [], flows), undefined)
})

test('requests of workflows show among the workflows, without those of chats', () => {
  assert.deepEqual(idsOf(flowAsks(pending, flows)), ['step', 'edit', 'board'])
  assert.deepEqual(idsOf(unledAsks(pending, jobs, flows)), ['board'])
})

test('a hidden request points to the place where it waits', () => {
  const chats = [{ id: 'b' }, { id: 'l' }]
  const elsewhere = (chat, asks = pending) => waitingElsewhere(asks, asksOf(asks, jobs, chat), chats, flows)
  assert.deepEqual(elsewhere('l'), { chat: chats[0] })
  assert.deepEqual(elsewhere('b'), { chat: chats[1] })
  assert.deepEqual(elsewhere('b', pending.slice(4)), { workflow: flows[1] })
  assert.equal(elsewhere('b', [pending[0]]), undefined)
})

test('the server says which chat and which run a request is from', () => {
  const asks = createAsks({ newId: () => 'a' })
  const stop = new AbortController()
  void asks.ask({ title: 'T', detail: 'D', chat: 'flow-w', run: 'r' }, stop.signal)
  assert.deepEqual(asks.list, [{ id: 'a', title: 'T', detail: 'D', chat: 'flow-w', run: 'r' }])
  stop.abort()
})

test('switching between agents shows only the requests and the running workflow of each', async (t) => {
  let finish
  const held = new Promise((resolve) => (finish = resolve))
  const server = space(t)(async (request, use) => {
    if (!request.chat) {
      await held
      return 'done'
    }
    if (request.messages.at(-1).note?.includes('there is news of work')) return 'Noted'
    if (request.place.agent === 'meldbot') await use('run_workflow', { workflow: 'News' })
    return use('create_workflow', { name: request.place.agent })
  }, { trusts: true })
  await server.make([add('write'), link('start', 'write')])
  const { device } = devices(t, server)
  const mirror = await device()
  const send = (chat, agent) => server.hub.send({ chat, agent, message: { id: `q-${chat}`, text: 'Go' } })
  send('b', 'meldbot')
  send('l', 'meldbot')
  await until(() => mirror.read().asks.length === 2 && mirror.read().jobs.length === 1)

  const view = (chat, { asks, jobs, workflows, runs, turns, tasks } = mirror.read()) => ({
    asks: asksOf(asks, jobs, chat).map(({ title }) => title),
    steps: backgroundOf(workflows, runs, turns, tasks, chat, jobs).map(({ name }) => name),
  })
  const byte = { asks: ['Byte wants to create a workflow'], steps: ['News'] }
  const luna = { asks: ['Luna wants to create a workflow'], steps: [] }
  assert.deepEqual([view('b'), view('l'), view('b'), view(null)], [byte, luna, byte, { asks: [], steps: [] }])
  const late = await device()
  assert.deepEqual([view('b', late.read()), view('l', late.read())], [byte, luna], 'also on a device that connects later')

  const { asks } = mirror.read()
  server.hub.approve({ id: asks.find(({ chat }) => chat === 'l').id, answer: false })
  await until(() => mirror.read().asks.length === 1)
  assert.deepEqual([view('l').asks, view('b')], [[], byte])

  await reply(server.hub, server.asks, false)
  finish()
  await until(() => mirror.read().jobs.length === 0 && !server.hub.working)
  assert.deepEqual(view('b'), { asks: [], steps: [] })
})

test('a request from a step of a workflow carries its run', async (t) => {
  const server = space(t)(async (request, use) => (request.chat ? use('run_workflow', { workflow: 'News' }) : request.guard.through(server.asks.ask)({ title: 'Risky', detail: 'x' }, new AbortController().signal).then(String)), { trusts: true })
  await server.make([add('write'), link('start', 'write')])
  server.hub.send({ chat: 'b', agent: 'meldbot', message: { id: 'q', text: 'Go' } })
  const seen = []
  await until(() => server.asks.list.length === 1)
  const { jobs } = server.hub.snapshot()
  assert.deepEqual(asksOf(server.asks.list, jobs, 'b').map(({ title, chat }) => [title, chat]), [['Risky', 'flow-w']])
  assert.deepEqual(asksOf(server.asks.list, jobs, 'l'), [])
  await reply(server.hub, server.asks, 'once', seen)
  assert.equal(seen[0].run, server.flows.runs[0].id)
})
