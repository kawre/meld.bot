import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { ASK_STATUS } from '../core/task-status.js'
import { createReturns } from '../server/returns.js'
import { pause, reply, space, until } from './flow-space.js'
import { startT3 } from './t3.js'

function png(width = 1, height = 1, length = 67) {
  const data = Buffer.alloc(length)
  data.write('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', 'latin1')
  data.writeUInt32BE(width, 16)
  data.writeUInt32BE(height, 20)
  return data
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const TASK = { project: 'meldbot', title: 'Fix login', task: 'Make the login work.' }

async function stage(t, act, { address = 'http://meldbot.test', maxBytes, wake = () => 'Told.' } = {}) {
  const t3 = await startT3()
  t.after(t3.close)
  const start = space(t)
  const woken = []
  const serve = () => start(async (request, use) => {
    const last = request.messages.at(-1)
    if (last.note?.includes('comes from the app')) {
      woken.push(last)
      return wake(use, last)
    }
    return act(use, request)
  }, { pause: () => pause(5), address, ...(maxBytes && { maxBytes }) })
  const stages = { server: serve() }
  const { links } = stages.server
  const { adapters: [{ id }] } = await links.save({ kind: 't3code', address: t3.url })
  await links.finish({ id, answer: t3.agree((await links.signIn({ id })).url) })
  await links.save({ id, agent: 'meldbot', on: true, asks: false })

  const door = createServer((req, res) => void createReturns(stages.server.adapters)(req, res, () => res.writeHead(418).end())).listen(0, '127.0.0.1')
  await once(door, 'listening')
  t.after(() => {
    door.closeAllConnections()
    door.close()
  })
  const local = (url) => {
    const parsed = new URL(url)
    return `http://127.0.0.1:${door.address().port}${parsed.pathname}${parsed.search}`
  }
  const send = async (url, { data = PNG, files, caption = 'The new login', ...options } = {}) => {
    const body = new FormData()
    if (files) {
      for (const [i, item] of files.entries()) body.append('picture', new Blob([item]), `shot-${i}.png`)
    } else if (data) {
      body.set('picture', new Blob([data]), 'shot.png')
    }
    if (caption) body.set('caption', caption)
    const response = await fetch(local(url), { method: 'POST', body, ...options })
    return [response.status, (await response.text()).trim()]
  }
  const stageFile = async (url, { data = PNG, caption, batch, order, ...options } = {}) => {
    const body = new FormData()
    if (data) body.set('picture', new Blob([data]), 'shot.png')
    if (caption !== undefined) body.set('caption', caption)
    if (batch !== undefined) body.set('batch', batch)
    if (order !== undefined) body.set('order', String(order))
    const response = await fetch(local(`${url}/stage`), { method: 'POST', body, ...options })
    return [response.status, (await response.text()).trim()]
  }
  const commitBatch = async (url, { caption, description, batch, order, format = 'form', ...options } = {}) => {
    let body
    const headers = { ...options.headers }
    if (format === 'json') {
      headers['content-type'] = 'application/json'
      body = JSON.stringify({ ...(caption !== undefined && { caption }), ...(description !== undefined && { description }), ...(batch !== undefined && { batch }), ...(order !== undefined && { order }) })
    } else if (format === 'urlencoded') {
      headers['content-type'] = 'application/x-www-form-urlencoded'
      const params = new URLSearchParams()
      if (caption !== undefined) params.set('caption', caption)
      if (batch !== undefined) params.set('batch', batch)
      if (order !== undefined) params.set('order', Array.isArray(order) ? order.join(',') : String(order))
      body = params.toString()
    } else if (format === 'empty') {
      body = undefined
    } else {
      const form = new FormData()
      if (caption !== undefined) form.set('caption', caption)
      if (description !== undefined) form.set('description', description)
      if (batch !== undefined) form.set('batch', batch)
      if (order !== undefined) form.set('order', Array.isArray(order) ? order.join(',') : String(order))
      body = form
    }
    const response = await fetch(local(`${url}/commit`), { method: 'POST', ...options, headers, body })
    return [response.status, (await response.text()).trim()]
  }
  const discardBatch = async (url, batch) => {
    const target = batch ? `${url}/stage?batch=${encodeURIComponent(batch)}` : `${url}/stage`
    const response = await fetch(local(target), { method: 'DELETE' })
    return [response.status, (await response.text()).trim()]
  }
  const getStored = (imageId) => stages.server.api(new Request(`http://localhost/api/image/${imageId}`))
  const messages = (chat = 'c') => stages.server.hub.snapshot().chats.find((one) => one.id === chat).messages
  const pictureMessages = (chat = 'c') => messages(chat).filter(({ files }) => files?.length)
  const pictures = (chat) => messages(chat).flatMap(({ role, files = [] }) => files.map(({ name, kind, data, image, width, height }) => ({ role, name, kind, data, image, width, height })))
  const handed = () => stages.server.store.readDoc('adapter-tasks').flatMap(({ pictures = [] }) => pictures)
  const idsOf = () => handed().flatMap(({ pictures }) => pictures.map(({ id }) => id))
  return { handed, idsOf, t3, id, woken, stages, serve, send, stageFile, commitBatch, discardBatch, getStored, local, messages, pictureMessages, pictures }
}

const readHanded = ({ note }) => note.split('\n').filter((line) => line.startsWith('{"caption"')).map((line) => JSON.parse(line))
const POLISH = { 'Updated login flow screens': 'Tak wygląda teraz logowanie', 'First screen': 'Pierwszy ekran', 'Second screen': 'Drugi ekran', 'Third screen': 'Trzeci ekran' }
const showInPolish = async (use, last) => {
  const said = []
  for (const { caption, pictures } of readHanded(last)) {
    said.push(await use('show_task_pictures', { caption: POLISH[caption] ?? caption, pictures: pictures.map((one) => ({ id: one.id, caption: POLISH[one.caption] ?? one.caption })) }))
  }
  return said.join() || 'Told.'
}
const addressIn = (text) => /'(https?:\/\/[^']+\/api\/task-picture\/[\w-]{43})\/stage'/.exec(text)?.[1]
const toldTo = (t3, task) => t3.threads.get(task).items.findLast(({ type }) => type === 'user_message').text

test('staging multiple pictures in order and committing hands them to the agent, which shows them as one group in the language of the chat', async (t) => {
  const { t3, stages, stageFile, commitBatch, getStored, woken, pictureMessages, messages } = await stage(t, async (use) => use('start_task', TASK), { wake: showInPolish })
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const text = toldTo(t3, 't1')
  assert.ok(text.startsWith('Make the login work.\n\n[From Meldbot'))
  const url = addressIn(text)
  assert.ok(url.startsWith('http://meldbot.test/api/task-picture/'))
  assert.match(stages.server.calls[0].instructions, /can send you pictures, such as screenshots/)
  assert.ok(!JSON.stringify(stages.server.store.readDoc('adapter-tasks')).includes(new URL(url).pathname.split('/').at(-1)), 'the address is not kept')

  const [s3Status, s3Body] = await stageFile(url, { data: png(30, 10), caption: 'Third screen', order: 3, headers: { accept: 'application/json' } })
  assert.equal(s3Status, 200)
  const staged3 = JSON.parse(s3Body)
  assert.equal(staged3.order, 3)

  const [s1Status, s1Body] = await stageFile(url, { data: png(10, 10), caption: 'First screen', order: 1, headers: { accept: 'application/json' } })
  assert.equal(s1Status, 200)

  const [s2Status] = await stageFile(url, { data: png(20, 10), caption: 'Second screen', order: 2 })
  assert.equal(s2Status, 200)

  assert.equal(pictureMessages().length, 0, 'staged pictures do not appear in the chat before commit')

  const [cStatus, cBody] = await commitBatch(url, { caption: 'Updated login flow screens' })
  assert.equal(cStatus, 200)
  assert.match(cBody, /^Handed over with your captions \([0-9a-f]{32}, [0-9a-f]{32}, [0-9a-f]{32}\)/)
  assert.equal(pictureMessages().length, 0, 'the words of the coding agent do not go to the chat by themselves')

  t3.end('t1', 'Fixed.')
  await until(() => messages().at(-1).text.startsWith('Shown, '))
  assert.equal(woken.length, 1)
  assert.match(woken[0].note, /the user has not seen[\s\S]*Fixed\.[\s\S]*Updated login flow screens/)
  assert.deepEqual(readHanded(woken[0])[0].pictures[0], { id: JSON.parse(s1Body).id, caption: 'First screen' })

  const groups = pictureMessages()
  assert.equal(groups.length, 1, 'all committed pictures appear in one grouped message')
  assert.equal(groups[0].text, 'Tak wygląda teraz logowanie')
  assert.ok(Number.isFinite(groups[0].at))
  assert.deepEqual(groups[0].files.map(({ name, width }) => [name, width]), [
    ['Pierwszy ekran', 10],
    ['Drugi ekran', 20],
    ['Trzeci ekran', 30],
  ])
  assert.ok(groups[0].files.every(({ data, image }) => data === '' && /^[0-9a-f]{32}$/.test(image)))

  const fetched = await getStored(groups[0].files[0].image)
  assert.equal(fetched.status, 200)
  assert.equal(fetched.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), png(10, 10))
  assert.equal(stages.server.hub.snapshot().chats[0].unread, true)
  assert.deepEqual(stages.server.hub.filesOf('c').map(({ name, from }) => [name, from]), [
    ['Pierwszy ekran', 'agent'],
    ['Drugi ekran', 'agent'],
    ['Trzeci ekran', 'agent'],
  ])

  await until(() => stages.server.store.readDoc('adapter-tasks').length === 0)
  assert.equal((await stageFile(url))[0], 404, 'the address ends with the task')
  assert.ok(!JSON.stringify(messages().map(({ text, files }) => ({ text, files }))).includes('screen'))
})

test('batches are isolated, explicit commit order works, and discarding frees quota', async (t) => {
  const { t3, stages, stageFile, commitBatch, discardBatch, handed } = await stage(t, async (use) => use('start_task', TASK))
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))

  const a1 = JSON.parse((await stageFile(url, { data: png(11, 10), caption: 'One', batch: 'alpha', headers: { accept: 'application/json' } }))[1])
  const a2 = JSON.parse((await stageFile(url, { data: png(22, 10), caption: 'Two', batch: 'alpha', headers: { accept: 'application/json' } }))[1])
  assert.equal((await stageFile(url, { data: png(33, 10), caption: 'Discard me', batch: 'beta' }))[0], 200)
  assert.equal((await stageFile(url, { data: png(44, 10), caption: 'Also discard', batch: 'beta' }))[0], 200)
  assert.match((await stageFile(url, { data: png(55, 10), batch: 'alpha' })).join(), /^400,At most 4 pictures/)

  assert.deepEqual(await discardBatch(url, 'beta'), [200, 'Discarded 2 staged picture(s).'])
  assert.equal((await stageFile(url, { data: png(55, 10), caption: 'Three', batch: 'alpha' }))[0], 200)

  assert.match((await commitBatch(url, { batch: 'alpha', order: ['missing'], format: 'json' })).join(), /^400,Unknown staged picture id/)
  const [status] = await commitBatch(url, { batch: 'alpha', description: 'Reordered batch', order: [a2.id, a1.id], format: 'json' })
  assert.equal(status, 200)

  const [group] = handed()
  assert.equal(group.caption, 'Reordered batch')
  assert.deepEqual(group.pictures.map(({ caption }) => caption), ['Two', 'One', 'Three'])
  assert.deepEqual(group.pictures.slice(0, 2).map(({ id }) => id), [a2.id, a1.id])
  assert.match((await commitBatch(url, { batch: 'alpha', caption: 'Again' })).join(), /^400,No staged pictures/)
})

test('storage limit automatically removes the oldest images and returns 404 for evicted ones', async (t) => {
  const { t3, stages, stageFile, commitBatch, getStored, idsOf } = await stage(
    t,
    async (use) => use('start_task', TASK),
    { maxBytes: 250 },
  )
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))

  assert.equal((await stageFile(url, { data: png(1, 1, 100), caption: 'Oldest' }))[0], 200)
  assert.equal((await commitBatch(url, { caption: 'First' }))[0], 200)

  assert.equal((await stageFile(url, { data: png(2, 1, 100), caption: 'Middle' }))[0], 200)
  assert.equal((await commitBatch(url, { caption: 'Second' }))[0], 200)

  assert.equal((await stageFile(url, { data: png(3, 1, 100), caption: 'Newest' }))[0], 200)
  assert.equal((await commitBatch(url, { caption: 'Third' }))[0], 200)

  const [first, second, third] = idsOf()
  assert.equal(stages.server.media.stats().count, 2)
  assert.equal(stages.server.media.stats().bytes, 200)

  const evicted = await getStored(first)
  assert.equal(evicted.status, 404)
  assert.deepEqual(await evicted.json(), { code: 'not-found', error: 'This image was removed from the server.' })
  assert.equal((await getStored(second)).status, 200)
  assert.equal((await getStored(third)).status, 200)
})

test('direct POST still works with one or more pictures and preserves backwards compatibility', async (t) => {
  const { t3, stages, send, getStored, handed } = await stage(t, async (use) => use('start_task', TASK))
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))

  assert.match((await send(url, { caption: ' Nowe   logowanie ' })).join(), /^200,Handed over .* shows it to the user/)
  assert.match((await send(url, { files: [png(12, 10), png(24, 10)], caption: 'Two at once' })).join(), /^200,Handed over .* shows them to the user/)

  const [one, two] = handed()
  assert.equal(one.caption, 'Nowe   logowanie')
  assert.equal(one.pictures[0].caption, 'Nowe logowanie')
  assert.equal((await getStored(one.pictures[0].id)).status, 200)
  assert.equal(two.caption, 'Two at once')
  assert.equal(two.pictures.length, 2)
})

test('only pictures sent to this chat can be shown, and one that was removed is refused', async (t) => {
  const said = []
  let ids
  const { t3, stages, send, idsOf, pictureMessages } = await stage(t, async (use, request) => {
    const { text } = request.messages.at(-1)
    if (text === 'Fix it') return use('start_task', TASK)
    const show = (pictures, caption = 'Podpis') => use('show_task_pictures', { pictures, caption })
    if (text === 'Elsewhere') return void said.push(await show([{ id: ids[0], caption: 'Obraz' }])) ?? 'No.'
    said.push(
      await show([]),
      await show([{ id: ids[1], caption: ' ' }]),
      await show([{ id: ids[1], caption: 'Obraz' }], ''),
      await show([{ id: ids[1], caption: 'Obraz' }, { id: ids[1], caption: 'Obraz' }]),
      await show([{ id: '../secret', caption: 'Obraz' }]),
      await show([{ id: ids[0], caption: 'Obraz' }]),
      await show([{ id: ids[1], caption: 'Obraz' }]),
    )
    return 'Yes.'
  }, { maxBytes: 150 })
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))
  for (const width of [1, 2]) assert.equal((await send(url, { data: png(width, 1, 100) }))[0], 200)
  ids = idsOf()
  await stages.server.say('Elsewhere', { chat: 'd', agent: 'meldbot' })
  assert.match(said.shift(), /^ERROR There is no picture/)
  await stages.server.say('Show it', { agent: 'meldbot' })
  assert.ok(said.slice(0, 6).every((text) => text.startsWith('ERROR')), said.join())
  assert.match(said[6], /^Shown, .*Do not repeat it in the reply\.$/)
  assert.deepEqual(pictureMessages().map(({ text, files }) => [text, files.map(({ image }) => image)]), [['Podpis', [ids[1]]]])
})

test('wrong pictures, addresses, methods, batches and limits are refused', async (t) => {
  const { t3, stages, send, stageFile, commitBatch, local, idsOf } = await stage(t, async (use) => use('start_task', TASK))
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))
  assert.equal((await send(`${url.slice(0, -4)}AAAA`))[0], 404)
  assert.equal((await fetch(local(`${url}/unknown`), { method: 'POST' })).status, 404)
  assert.equal((await send(url, { headers: { origin: 'https://evil.example' } }))[0], 403)
  assert.equal((await fetch(local(url))).status, 405)
  assert.equal((await fetch(local(`${url}/stage`))).status, 405)
  assert.equal((await fetch(local('http://x/api/info'))).status, 418, 'everything else goes on')
  assert.match((await stageFile(url, { data: Buffer.from('<svg/>') })).join(), /^400,This is not a PNG/)
  assert.match((await stageFile(url, { data: null })).join(), /^400,Send a form/)
  assert.match((await stageFile(url, { batch: '../bad' })).join(), /^400,Invalid batch name/)
  assert.match((await stageFile(url, { order: -1 })).join(), /^400,Order must be/)
  assert.match((await send(url, { data: null })).join(), /^400,Send a form/)
  assert.match((await send(url, { caption: '' })).join(), /^400,The caption is missing/)
  assert.equal((await stageFile(url, { data: Buffer.alloc(5 * 1024 * 1024) }).catch(() => [413]))[0], 413)
  assert.match((await commitBatch(url, { format: 'empty' })).join(), /^400,No staged pictures/)
  assert.equal(idsOf().length, 0)

  assert.equal((await stageFile(url))[0], 200)
  assert.match((await commitBatch(url, { format: 'empty' })).join(), /^400,The caption is missing/)
  const badJson = await fetch(local(`${url}/commit`), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' })
  assert.equal(badJson.status, 400)
  assert.equal((await commitBatch(url, { caption: 'From urlencoded', format: 'urlencoded' }))[0], 200)
  for (let left = 3; left > 0; left--) assert.equal((await send(url))[0], 200)
  assert.match((await stageFile(url)).join(), /^400,At most 4 pictures/)
  assert.equal(idsOf().length, 4)
})

test('a stored chat picture can be forwarded to another task, and an evicted one is refused cleanly', async (t) => {
  let step = 0
  const results = []
  const { t3, stages, stageFile, commitBatch, idsOf } = await stage(
    t,
    async (use) => {
      step++
      if (step === 1) return use('start_task', TASK)
      if (step % 2 === 0) return use('show_task_pictures', { caption: 'Shot', pictures: [{ id: idsOf().at(-1), caption: 'Shot' }] })
      const out = await use('message_task', { task: '#1', message: 'Check this shot', attachments: ['chat-1'] })
      results.push(out)
      return out
    },
    { maxBytes: 150 },
  )
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))
  assert.equal((await stageFile(url, { data: png(10, 10, 100), caption: 'First shot' }))[0], 200)
  assert.equal((await commitBatch(url, { caption: 'First shot' }))[0], 200)

  await stages.server.say('Show first', { agent: 'meldbot' })
  await stages.server.say('Forward first', { agent: 'meldbot' })
  assert.equal(t3.uploads.size, 1)

  const secondUrl = addressIn(toldTo(t3, 't1'))
  assert.equal((await stageFile(secondUrl, { data: png(20, 10, 100), caption: 'Second shot' }))[0], 200)
  assert.equal((await commitBatch(secondUrl, { caption: 'Second shot' }))[0], 200)

  await stages.server.say('Show second', { agent: 'meldbot' })
  await stages.server.say('Forward evicted', { agent: 'meldbot' })
  assert.match(results.at(-1), /was removed from the server/)
})

test('staged batches survive a restart, a new message brings a new address, and stopping cleans up staged files', async (t) => {
  let step = 0
  const said = []
  const { t3, stages, serve, stageFile, commitBatch, getStored, handed } = await stage(t, async (use) => {
    step++
    if (step === 1) return use('start_task', TASK)
    if (step === 2) {
      said.push(await use('message_task', { task: '#1', message: 'Send a screenshot.' }), await use('read_task', { task: '#1' }))
      return 'Sent.'
    }
    said.push(await use('stop_task', { task: '#1' }))
    return 'Stopped.'
  })
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const first = addressIn(toldTo(t3, 't1'))
  const staged = JSON.parse((await stageFile(first, { caption: 'Before restart', headers: { accept: 'application/json' } }))[1])
  stages.server.close()
  stages.server = serve()
  assert.equal((await commitBatch(first, { caption: 'After restart' }))[0], 200)
  assert.equal((await getStored(staged.id)).status, 200)

  assert.equal(handed()[0].caption, 'After restart')

  await stages.server.say('Show me', { agent: 'meldbot' })
  const second = addressIn(toldTo(t3, 't1'))
  assert.notEqual(second, first)
  assert.match(said[1], /Send a screenshot\./)
  assert.ok(!said[1].includes('task-picture') && !said[1].includes('[From Meldbot'), 'the leading agent does not get the address')
  assert.equal((await stageFile(second, { caption: 'Before the stop', batch: 'done' }))[0], 200)
  assert.equal((await commitBatch(second, { batch: 'done' }))[0], 200)
  const abandoned = JSON.parse((await stageFile(second, { caption: 'Will be stopped', headers: { accept: 'application/json' } }))[1])
  assert.ok(stages.server.media.readStaged(abandoned.id))
  await stages.server.say('Stop it', { agent: 'meldbot' })
  assert.equal((await commitBatch(second, { caption: 'Late' }))[0], 404)
  assert.equal(stages.server.media.readStaged(abandoned.id), null, 'uncommitted staged files are cleaned up on stop')
  assert.match(said[2], /told to stop[\s\S]*the user has not seen[\s\S]*Before the stop/)
})

test('archiving a task hands over the pictures nobody has seen', async (t) => {
  let step = 0
  const said = []
  const { t3, stages, send } = await stage(t, async (use) => {
    if (++step === 1) return use('start_task', TASK)
    said.push(await use('archive_task', { task: '#1' }))
    return 'Archived.'
  })
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const address = addressIn(toldTo(t3, 't1'))
  assert.equal((await send(address, { caption: 'Before the end' }))[0], 200)
  await stages.server.say('Drop it', { agent: 'meldbot' })
  assert.match(said[0], /stopped and archived[\s\S]*the user has not seen[\s\S]*Before the end/)
  assert.equal((await send(address, { caption: 'Late' }))[0], 404)
})

test('a message taken into the same answer adds an address to it', async (t) => {
  let step = 0
  const { t3, stages, send } = await stage(t, async (use) => (++step === 1 ? use('start_task', TASK) : use('message_task', { task: '#1', message: 'And a screenshot.' })))
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const first = addressIn(toldTo(t3, 't1'))
  const real = Map.prototype.get.call(t3.threads, 't1')
  const { run } = real
  Object.defineProperty(real, 'run', { get: () => run, set() {} })
  await stages.server.say('Show me', { agent: 'meldbot' })
  assert.equal(stages.server.store.readDoc('adapter-tasks').length, 1)
  assert.equal((await send(first))[0], 200)
  assert.equal((await send(addressIn(toldTo(t3, 't1'))))[0], 200)
})

test('the user is told in the question, and without an address nothing changes', async (t) => {
  const one = await stage(t, async (use) => use('start_task', TASK))
  await one.stages.server.links.save({ id: one.id, asks: true })
  const seen = []
  await Promise.all([one.stages.server.say('Fix it', { agent: 'meldbot' }), reply(one.stages.server.hub, one.stages.server.asks, 'once', seen)])
  assert.match(seen[0].note, /can send pictures back to this chat/)
  const other = await stage(t, async (use) => use('start_task', TASK), { address: null })
  await other.stages.server.say('Fix it', { agent: 'meldbot' })
  assert.equal(toldTo(other.t3, 't1'), `${TASK.task}${ASK_STATUS}`)
  assert.ok(!other.stages.server.calls[0].instructions.includes('can send pictures'))
})

test('a batch that could not be stored can be committed again, and nothing older is removed for it', async (t) => {
  const { t3, stages, send, stageFile, commitBatch, getStored, idsOf } = await stage(t, async (use) => use('start_task', TASK), { maxBytes: 250 })
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))
  const { store, media } = stages.server
  assert.equal((await send(url, { data: png(9, 1, 100), caption: 'Older' }))[0], 200)
  const [older] = idsOf()
  for (const order of [1, 2]) assert.equal((await stageFile(url, { data: png(order, 1, 100), order }))[0], 200)

  const errors = t.mock.method(console, 'error', () => {})
  const broken = t.mock.method(store, 'writeDoc', () => { throw Object.assign(new Error('disk is full: /data/meldbot.db'), { code: 'ERR_SQLITE_ERROR' }) })
  assert.deepEqual(await commitBatch(url, { caption: 'Both' }), [500, 'This could not be done.'])
  assert.deepEqual(await send(url, { data: png(3, 1, 100) }), [500, 'This could not be done.'])
  assert.ok(errors.mock.callCount() >= 2)
  assert.equal(media.stats().count, 1)
  assert.equal((await getStored(older)).status, 200)

  broken.mock.restore()
  assert.equal((await commitBatch(url, { caption: 'Both' }))[0], 200)
  assert.equal(idsOf().length, 3)
  assert.equal((await getStored(older)).status, 404)
})

test('pictures sent before a newer message to the task are not lost', async (t) => {
  let step = 0
  const { t3, stages, send, woken } = await stage(t, async (use) => (++step === 1 ? use('start_task', TASK) : use('message_task', { task: '#1', message: 'One more thing.' })))
  await stages.server.say('Fix it', { agent: 'meldbot' })
  assert.equal((await send(addressIn(toldTo(t3, 't1'))))[0], 200)
  await stages.server.say('Go on', { agent: 'meldbot' })
  t3.end('t1', 'All done.')
  await until(() => woken.some(({ note }) => note.includes('All done.')) && stages.server.store.readDoc('adapter-tasks').length === 0)
  assert.equal(woken.flatMap(readHanded).length, 1)
})

test('pictures nobody has shown go away with their chat', async (t) => {
  const { t3, stages, send } = await stage(t, async (use) => use('start_task', TASK))
  await stages.server.say('Fix it', { agent: 'meldbot' })
  assert.equal((await send(addressIn(toldTo(t3, 't1'))))[0], 200)
  const { media } = stages.server
  media.sweep(new Set(), new Set(), new Set(['other']))
  assert.equal(media.stats().count, 1)
  media.sweep(new Set(), new Set(), new Set(['c']))
  assert.equal(media.stats().count, 0)
})

test('a deleted chat takes no pictures and stores none until it is restored', async (t) => {
  const { t3, stages, send, stageFile, commitBatch } = await stage(t, async (use) => use('start_task', TASK))
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))
  const { hub, media } = stages.server
  assert.equal((await stageFile(url))[0], 200)
  hub.remove({ chat: 'c' })
  for (let left = 5; left > 0; left--) assert.match((await send(url)).join(), /^400,This chat no longer exists/)
  assert.match((await stageFile(url)).join(), /^400,This chat no longer exists/)
  assert.match((await commitBatch(url, { caption: 'Late' })).join(), /^400,This chat no longer exists/)
  assert.equal(media.stats().count, 0)
  hub.restore({ chat: 'c' })
  assert.equal((await commitBatch(url, { caption: 'Back' }))[0], 200)
  assert.equal(media.stats().count, 1)
})

test('a trouble with the disk is logged and its path is not told', async (t) => {
  const { t3, stages, stageFile } = await stage(t, async (use) => use('start_task', TASK))
  await stages.server.say('Fix it', { agent: 'meldbot' })
  const url = addressIn(toldTo(t3, 't1'))
  const problem = Object.assign(new Error("EACCES: permission denied, open '/data/staging/x.tmp'"), { code: 'EACCES' })
  const errors = t.mock.method(console, 'error', () => {})
  t.mock.method(stages.server.media, 'stage', () => { throw problem })
  assert.deepEqual(await stageFile(url), [500, 'This could not be done.'])
  assert.equal(errors.mock.calls[0].arguments[0], problem)
})
