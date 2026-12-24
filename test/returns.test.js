import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { ASK_STATUS } from '../core/task-status.js'
import { createReturns } from '../server/returns.js'
import { pause, reply, space, until } from './flow-space.js'
import { startT3 } from './t3.js'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const TASK = { project: 'meldbot', title: 'Fix login', task: 'Make the login work.' }

async function stage(t, act, { address = 'http://meldbot.test' } = {}) {
  const t3 = await startT3()
  t.after(t3.close)
  const start = space(t)
  const woken = []
  const serve = () => start(async (request, use) => {
    const last = request.messages.at(-1)
    if (last.note?.includes('comes from the app')) {
      woken.push(last)
      return 'Told.'
    }
    return act(use, request)
  }, { pause: () => pause(5), address })
  const stages = { server: serve() }
  const { links } = stages.server
  const { adapters: [{ id }] } = await links.save({ kind: 't3code', address: t3.url })
  await links.finish({ id, answer: t3.agree((await links.signIn({ id })).url) })
  await links.save({ id, agent: 'byte', on: true, asks: false })

  const door = createServer((req, res) => void createReturns(stages.server.adapters)(req, res, () => res.writeHead(418).end())).listen(0, '127.0.0.1')
  await once(door, 'listening')
  t.after(() => {
    door.closeAllConnections()
    door.close()
  })
  const local = (url) => `http://127.0.0.1:${door.address().port}${new URL(url).pathname}`
  const send = async (url, { data = PNG, caption = 'The new login', ...options } = {}) => {
    const body = new FormData()
    if (data) body.set('picture', new Blob([data]), 'shot.png')
    if (caption) body.set('caption', caption)
    const response = await fetch(local(url), { method: 'POST', body, ...options })
    return [response.status, (await response.text()).trim()]
  }
  const messages = (chat = 'c') => stages.server.hub.snapshot().chats.find((one) => one.id === chat).messages
  const pictures = (chat) => messages(chat).flatMap(({ role, files = [] }) => files.map(({ name, kind, data }) => ({ role, name, kind, data })))
  return { t3, id, woken, stages, serve, send, local, messages, pictures }
}
const addressIn = (text) => /'(https?:\/\/[^']+\/api\/task-picture\/[\w-]{43})'/.exec(text)?.[1]
const toldTo = (t3, task) => t3.threads.get(task).items.findLast(({ type }) => type === 'user_message').text

test('a coding agent sends a picture to the chat, and the leading agent hears its caption', async (t) => {
  const { t3, stages, send, woken, pictures, messages } = await stage(t, async (use) => use('start_task', TASK))
  await stages.server.say('Fix it', { agent: 'byte' })
  const text = toldTo(t3, 't1')
  assert.ok(text.startsWith('Make the login work.\n\n[From Meldbot'))
  const url = addressIn(text)
  assert.ok(url.startsWith('http://meldbot.test/api/task-picture/'))
  assert.match(stages.server.calls[0].instructions, /can send pictures, such as screenshots, straight to this chat/)
  assert.ok(!JSON.stringify(stages.server.store.readDoc('adapter-tasks')).includes(new URL(url).pathname.split('/').at(-1)), 'the address is not kept')

  assert.deepEqual(await send(url, { caption: ' Nowe   logowanie ' }), [200, 'The user can see it in the chat.'])
  assert.deepEqual(pictures(), [{ role: 'assistant', name: 'Nowe logowanie', kind: 'image', data: `data:image/png;base64,${PNG.toString('base64')}` }])
  assert.equal(stages.server.hub.snapshot().chats[0].unread, true)
  assert.deepEqual(stages.server.hub.filesOf('c').map(({ name, from }) => [name, from]), [['Nowe logowanie', 'agent']])

  t3.end('t1', 'Fixed.')
  await until(() => woken.length === 1)
  assert.match(woken[0].note, /Fixed\.[\s\S]*Pictures it has already shown to the user in this chat: \\?"Nowe logowanie/)
  await until(() => stages.server.store.readDoc('adapter-tasks').length === 0)
  assert.equal((await send(url))[0], 404, 'the address ends with the task')
  assert.equal(pictures().length, 1)
  assert.equal(messages().at(-1).text, 'Told.')
})

test('a picture that comes during a reply stays in the chat after it', async (t) => {
  let go
  let step = 0
  const { t3, stages, send, pictures, messages } = await stage(t, async (use) => {
    if (++step === 1) return use('start_task', TASK)
    await new Promise((resolve) => (go = resolve))
    return 'Paris.'
  })
  await stages.server.say('Fix it', { agent: 'byte' })
  const talk = stages.server.say('Capital of France?', { agent: 'byte' })
  await until(() => go)
  assert.equal((await send(addressIn(toldTo(t3, 't1'))))[0], 200)
  await until(() => stages.server.hub.snapshot().turns.c?.tail.some(({ files }) => files))
  go()
  await talk
  assert.equal(pictures().length, 1)
  assert.equal(messages().at(-1).text, 'Paris.')
})

test('a wrong picture, address or page is refused, and there is a limit', async (t) => {
  const { t3, stages, send, local, pictures } = await stage(t, async (use) => use('start_task', TASK))
  await stages.server.say('Fix it', { agent: 'byte' })
  const url = addressIn(toldTo(t3, 't1'))
  assert.equal((await send(`${url.slice(0, -4)}AAAA`))[0], 404)
  assert.equal((await send(url, { headers: { origin: 'https://evil.example' } }))[0], 403)
  assert.equal((await fetch(local(url))).status, 405)
  assert.equal((await fetch(local('http://x/api/info'))).status, 418, 'everything else goes on')
  assert.match((await send(url, { data: Buffer.from('<svg/>') })).join(), /^400,This is not a PNG/)
  assert.match((await send(url, { data: null })).join(), /^400,Send a form/)
  assert.match((await send(url, { caption: '' })).join(), /^400,The caption is missing/)
  assert.equal((await send(url, { data: Buffer.alloc(5 * 1024 * 1024) }).catch(() => [413]))[0], 413)
  assert.equal(pictures().length, 0)
  for (let left = 4; left > 0; left--) assert.equal((await send(url))[0], 200)
  assert.match((await send(url)).join(), /^400,At most 4 pictures/)
  assert.equal(pictures().length, 4)
})

test('an address works after a restart, a new message brings a new one, and stopping ends them', async (t) => {
  let step = 0
  const said = []
  const { t3, stages, serve, send, pictures } = await stage(t, async (use) => {
    step++
    if (step === 1) return use('start_task', TASK)
    if (step === 2) {
      said.push(await use('message_task', { task: '#1', message: 'Send a screenshot.' }), await use('read_task', { task: '#1' }))
      return 'Sent.'
    }
    return use('stop_task', { task: '#1' })
  })
  await stages.server.say('Fix it', { agent: 'byte' })
  const first = addressIn(toldTo(t3, 't1'))
  stages.server.close()
  stages.server = serve()
  assert.equal((await send(first))[0], 200)
  await stages.server.say('Show me', { agent: 'byte' })
  const second = addressIn(toldTo(t3, 't1'))
  assert.notEqual(second, first)
  assert.match(said[1], /Send a screenshot\./)
  assert.ok(!said[1].includes('task-picture') && !said[1].includes('[From Meldbot'), 'the leading agent does not get the address')
  assert.equal((await send(second))[0], 200)
  await stages.server.say('Stop it', { agent: 'byte' })
  assert.equal((await send(second))[0], 404)
  assert.equal(pictures().length, 2)
})

test('a message taken into the same answer adds an address to it', async (t) => {
  let step = 0
  const { t3, stages, send } = await stage(t, async (use) => (++step === 1 ? use('start_task', TASK) : use('message_task', { task: '#1', message: 'And a screenshot.' })))
  await stages.server.say('Fix it', { agent: 'byte' })
  const first = addressIn(toldTo(t3, 't1'))
  const real = Map.prototype.get.call(t3.threads, 't1')
  const { run } = real
  Object.defineProperty(real, 'run', { get: () => run, set() {} })
  await stages.server.say('Show me', { agent: 'byte' })
  assert.equal(stages.server.store.readDoc('adapter-tasks').length, 1)
  assert.equal((await send(first))[0], 200)
  assert.equal((await send(addressIn(toldTo(t3, 't1'))))[0], 200)
})

test('the user is told in the question, and without an address nothing changes', async (t) => {
  const one = await stage(t, async (use) => use('start_task', TASK))
  await one.stages.server.links.save({ id: one.id, asks: true })
  const seen = []
  await Promise.all([one.stages.server.say('Fix it', { agent: 'byte' }), reply(one.stages.server.hub, one.stages.server.asks, 'once', seen)])
  assert.match(seen[0].note, /can send pictures back to this chat/)
  const other = await stage(t, async (use) => use('start_task', TASK), { address: null })
  await other.stages.server.say('Fix it', { agent: 'byte' })
  assert.equal(toldTo(other.t3, 't1'), `${TASK.task}${ASK_STATUS}`)
  assert.ok(!other.stages.server.calls[0].instructions.includes('can send pictures'))
})
