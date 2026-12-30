import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBackground } from '../core/background.js'
import { ChatError } from '../core/ports.js'
import { pause, space, until } from './flow-space.js'
import { startT3 } from './t3.js'

const TASK = { project: 'meldbot', title: 'Fix login', task: 'Make the login work.' }
const isNews = ({ messages }) => messages.at(-1).note?.includes('comes from the app')

async function stage(t, answerNews = () => 'Told.') {
  const t3 = await startT3()
  t.after(t3.close)
  const start = space(t)
  const woken = []
  const serve = (options) => start(async (request, use, signal) => {
    if (!isNews(request)) return request.messages.at(-1).text === 'Go' ? use('start_task', TASK) : answerNews(request, signal)
    woken.push(request.messages.at(-1))
    return answerNews(request, signal)
  }, { pause: () => pause(5), ...options })
  const server = serve()
  const { adapters: [{ id }] } = await server.links.save({ kind: 't3code', address: t3.url })
  const signIn = async (one) => one.links.finish({ id, answer: t3.agree((await one.links.signIn({ id })).url) })
  await signIn(server)
  await server.links.save({ id, agent: 'meldbot', on: true, asks: false })
  return { t3, server, serve, woken, id, signIn }
}
const jobs = (server) => server.store.readDoc('adapter-tasks')
const shut = (server) => {
  server.close()
  server.store.close()
}

for (const goesOn of [false, true]) test(`news that waits for a busy agent is saved and survives a restart${goesOn ? ', also when the task goes on' : ''}`, async (t) => {
  let hold = true
  const { t3, server, serve, woken } = await stage(t, () => (hold ? new Promise(() => {}) : 'Told.'))
  await server.say('Go', { agent: 'meldbot' })
  server.hub.send({ chat: 'c', message: { id: 'busy', text: 'Something else' } })
  t3.threads.get('t1').watching = goesOn
  t3.end('t1', 'Fixed.\n\nTask status: done')
  await until(() => jobs(server)[0].news?.length === 1)
  assert.match(jobs(server)[0].news[0].note, /Fixed\./)
  assert.equal(woken.length, 0)
  shut(server)
  t3.down = true
  hold = false
  const next = serve()
  await until(() => woken.length === 1)
  assert.match(woken[0].note, /Fixed\./)
  await until(() => !(jobs(next)[0]?.news?.length > 0))
  assert.equal(jobs(next).length, goesOn ? 1 : 0)
  await pause(50)
  assert.equal(woken.length, 1)
})

test('news the agent could not take in is repeated in place until it does', async (t) => {
  let left = 2
  const { t3, server, woken } = await stage(t)
  const { reply } = server.chat
  server.chat.reply = (...given) => {
    if (given[0].messages.at(-1).note && left-- > 0) throw new ChatError('network', 'The model is away.')
    return reply(...given)
  }
  await server.say('Go', { agent: 'meldbot' })
  t3.end('t1', 'Fixed.')
  await until(() => woken.length === 1 && jobs(server).length === 0)
  const { messages } = server.hub.snapshot().chats[0]
  assert.equal(messages.filter(({ by }) => by === 'background').length, 1)
  assert.equal(messages.find(({ by }) => by === 'background').delivery, 'received')
  assert.ok(!messages.some(({ error }) => error))
})

test('news the agent has read is not repeated when the mark itself was lost', async (t) => {
  const { t3, server, serve, woken } = await stage(t)
  await server.say('Go', { agent: 'meldbot' })
  t3.end('t1', 'Fixed.')
  await until(() => woken.length === 1 && jobs(server).length === 0)
  const { id, text, note } = server.hub.snapshot().chats[0].messages.find(({ by }) => by === 'background')
  server.store.writeDoc('adapter-tasks', [{ id: 'j', chat: 'c', ended: true, news: [{ id, text, note }] }])
  shut(server)
  const next = serve()
  await until(() => jobs(next).length === 0)
  assert.equal(woken.length, 1)
})

test('answers given while the connection was gone arrive together, in one message', async (t) => {
  const { t3, server, woken } = await stage(t)
  await server.say('Go', { agent: 'meldbot' })
  t3.down = true
  await pause(60)
  t3.end('t1', 'First report.')
  for (const text of ['Second report.', 'Last report.']) {
    t3.resume('t1')
    const { items, run } = t3.threads.get('t1')
    for (let count = 0; count < 15; count++) items.push({ type: 'assistant_message', text: `${text} Step ${count}`, runId: run })
    t3.end('t1', text)
  }
  t3.down = false
  await until(() => woken.length === 1 && jobs(server).length === 0)
  assert.equal(woken[0].text, 'Task finished: #1 Fix login')
  assert.match(woken[0].note, /Last report\.[\s\S]*reported earlier[\s\S]*First report\.[\s\S]*Second report\./)
})

test('an expired sign-in and an error over there only delay the answer', async (t) => {
  const { t3, server, woken, signIn } = await stage(t)
  await server.say('Go', { agent: 'meldbot' })
  t3.refuse = 'Starting up.'
  await pause(60)
  assert.equal(woken.length, 0)
  t3.refuse = undefined
  t3.token = 'changed'
  await until(() => woken.length === 1)
  assert.equal(woken[0].text, 'Task cannot be checked for now: #1 Fix login')
  await pause(60)
  assert.equal(woken.length, 1)
  t3.end('t1', 'Fixed.')
  await signIn(server)
  await until(() => woken.length === 2)
  assert.match(woken[1].note, /Fixed\./)
  await until(() => jobs(server).length === 0)
})

test('a long task outlives a short break in the connection', async (t) => {
  let time = Date.now()
  const { t3, server, serve, woken } = await stage(t)
  await server.say('Go', { agent: 'meldbot' })
  shut(server)
  time += 25 * 60 * 60_000
  t3.down = true
  const next = serve({ now: () => time })
  await pause(60)
  t3.end('t1', 'Fixed.')
  t3.down = false
  await until(() => woken.length === 1 && jobs(next).length === 0)
  assert.equal(woken[0].text, 'Task finished: #1 Fix login')
})

test('a task whose start was not confirmed is asked for again and followed, not started twice', async (t) => {
  const { t3, server, woken } = await stage(t)
  let cuts = 1
  t3.cut = (tool) => tool === 't3_thread_launch' && cuts-- > 0
  await server.say('Go', { agent: 'meldbot' })
  assert.equal(t3.threads.size, 1)
  t3.end('t1', 'Fixed.')
  await until(() => woken.length === 1)
})

test('a task stopped over there is not left in silence', async (t) => {
  const { t3, server, woken } = await stage(t)
  await server.say('Go', { agent: 'meldbot' })
  t3.end('t1', 'Half done.', 'interrupted')
  await until(() => woken.length === 1)
  assert.equal(woken[0].text, 'Task was stopped: #1 Fix login')
  assert.match(woken[0].note, /Half done\./)
})

test('a stop that did not arrive leaves the task followed', async (t) => {
  const { t3, server, woken } = await stage(t)
  await server.say('Go', { agent: 'meldbot' })
  const said = []
  const call = server.adapters.open({ chat: 'c', nameOf: (id) => id, onAction: () => {} })
  t3.cut = (tool) => tool === 't3_thread_interrupt'
  t3.end = ((end) => (id, text, status) => status === 'interrupted' ? undefined : end(id, text, status))(t3.end)
  await call(['meldbot'], server.links.held('meldbot'), 'stop_task', { task: '#1' }, new AbortController().signal).catch(({ message }) => said.push(message))
  assert.match(said[0], /not responding/)
  t3.end('t1', 'Fixed.')
  await until(() => woken.length === 1)
  assert.match(woken[0].note, /Fixed\./)
})

test('any work in the background keeps its result until it is read', async () => {
  const docs = new Map()
  const store = { readDoc: (name) => docs.get(name), writeDoc: (name, data) => docs.set(name, structuredClone(data)) }
  const seen = []
  const answers = [false, false, true]
  const hub = { wake: async (message) => (seen.push(message), answers.shift()) }
  const open = (outcome, pause = async () => {}) => createBackground({ store, doc: 'work', by: 'editor', hub: () => hub, outcome, pause })
  const first = open(async () => ({ text: 'Workflow finished: News', note: 'The result.' }), () => new Promise(() => {}))
  first.begin({ chat: 'c' })
  await until(() => seen.length === 1)
  first.close()
  assert.match(docs.get('work')[0].news[0].note, /The result\./)
  open(() => assert.fail('the work is not done again'))
  await until(() => docs.get('work').length === 0)
  assert.deepEqual(seen.map(({ message }) => message), Array(3).fill(seen[0].message))
})

test('a finished text is shown in the chat once, after the reply in progress, and without asking a model', async (t) => {
  let go
  let asked = 0
  const { hub } = space(t)(async () => (asked++, await new Promise((resolve) => (go = resolve)), 'Done.'))
  hub.send({ chat: 'c', agent: 'meldbot', message: { id: 'one', text: 'First' } })
  await until(() => go)
  const news = { chat: 'c', by: 'editor', message: 'news', text: 'Workflow finished: News', note: 'Material.', said: 'The report.' }
  const first = hub.bring(news)
  go()
  assert.equal(await first, true)
  assert.equal(await hub.bring(news), true)
  assert.equal(await hub.bring({ ...news, chat: 'gone' }), true)
  assert.equal(asked, 1)
  assert.deepEqual(hub.snapshot().chats[0].messages.map(({ text }) => text), ['First', 'Done.', 'Workflow finished: News', 'The report.'])
})

test('what the user adds during a reply, and a picture from an agent, survive a crash', async (t) => {
  const start = space(t)
  const server = start(() => new Promise(() => {}))
  server.hub.send({ chat: 'c', agent: 'meldbot', message: { id: 'one', text: 'First' } })
  await until(() => server.hub.snapshot().turns.c?.accepted)
  server.hub.send({ chat: 'c', message: { id: 'two', text: 'And also this' } })
  server.hub.show({ chat: 'c', picture: { name: 'shot', kind: 'image', data: 'data:image/png;base64,AA==' } })
  server.store.close()

  const next = start(async ({ messages }) => messages.map(({ text }) => text).join('|'))
  const { messages } = next.hub.snapshot().chats[0]
  assert.deepEqual(messages.map(({ text, delivery, files }) => [text, delivery, files?.[0].name]), [['First', 'failed', undefined], ['And also this', 'failed', undefined], ['', undefined, 'shot'], ['', undefined, undefined]])
  assert.match(messages.at(-1).error, /closed during the reply/)
  assert.deepEqual(next.store.readDoc('coming'), {})
  next.hub.retry({ chat: 'c', after: messages.at(-1).id })
  await until(() => !next.hub.snapshot().turns.c)
  assert.equal(next.hub.snapshot().chats[0].messages.at(-1).text, 'First|And also this')
})

test('a finished reply leaves nothing waiting', async (t) => {
  let go
  const { hub, store } = space(t)(async () => (await new Promise((resolve) => (go = resolve)), 'Done.'))
  hub.send({ chat: 'c', agent: 'meldbot', message: { id: 'one', text: 'First' } })
  await until(() => go)
  hub.send({ chat: 'c', message: { id: 'two', text: 'More' } })
  assert.equal(store.readDoc('coming').c.length, 1)
  await until(() => (go(), !hub.snapshot().turns.c))
  assert.deepEqual(store.readDoc('coming'), {})
  assert.equal(hub.snapshot().chats[0].messages.filter(({ id }) => id === 'two').length, 1)
})
