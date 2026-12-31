import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { ACCESS, COMMANDS } from '../core/access.js'
import { createAsks } from '../core/asks.js'
import { createGuard, isWider, modeOf } from '../core/guard.js'
import { createTimeline } from '../core/timeline.js'
import { createTrail, describeOwn, isRoutine, LIMITS, readDeeds, showGiven, titleOf } from '../core/trail.js'
import { redact } from '../core/secrets.js'
import { describeSettings } from '../core/catalog.js'
import { createBackend } from '../server/backend.js'
import { createAcpProvider } from '../providers/acp.js'
import { inputOf, resultOf } from '../providers/actions.js'
import { createChatGPT } from '../providers/chatgpt.js'
import { createClaude } from '../providers/claude.js'
import { createConsent } from '../providers/consent.js'
import { fromServer, setLanguage } from '../src/i18n/index.ts'
import { ui } from '../src/i18n/pl.ts'
import { isWider as isWiderHere, modes, nameOfMode } from '../src/lib/access.ts'
import { nameDeed, statusOf } from '../src/lib/activity.ts'
import { deadlineOf, writeAsk } from '../src/lib/asks.ts'
import { deedStates, foldAt, gather, iconOf } from '../src/lib/deeds.ts'
import { replyView } from '../src/lib/useReplyView.ts'
import { add, devices, isEditor, link, pause, post, reply, space, until } from './flow-space.js'

const signal = () => new AbortController().signal
/** What the agent can change in the app itself. */
const COMMANDS_OF_THE_APP = Object.values(COMMANDS).flatMap(({ actions = [] }) => actions)
const deedsOf = (hub, id = 'c') => hub.snapshot().chats.find((chat) => chat.id === id).messages.flatMap(({ deeds }) => deeds ?? [])
const CODE = 'from meldbot import *\nresult = agent("Work", "Do it.")\nend("End", after=result)\n'
const create = { name: 'Notes', description: 'Collects notes', code: CODE }

test('the guard asks by the mode of the chat, which counts from the moment it changes', async () => {
  const asked = []
  let mode
  const guard = createGuard({ mode: () => mode })
  const permit = guard.through(async (request) => (asked.push(request), 'once'))
  const requests = async (now) => {
    mode = now
    asked.length = 0
    for (const routine of [true, false]) await permit({ title: String(routine), detail: '', routine }, signal())
    return asked.map(({ title, once }) => [title, once])
  }
  assert.deepEqual(await requests('normal'), [['false', undefined]])
  assert.deepEqual(await requests('ask'), [['true', true], ['false', true]])
  assert.deepEqual(await requests('full'), [])
  assert.deepEqual([modeOf({}), modeOf({ access: 'root' }), modeOf({ access: 'full' })], ['normal', 'normal', 'full'])
  assert.ok(isWider('full', 'normal') && isWider('normal', 'ask') && !isWider('ask', 'ask') && !isWider('ask', 'full'))
  assert.equal(await permit({ title: '', detail: '' }, AbortSignal.abort()), false)
})

test('work nobody watches gets a no in the end, and does not wait again', async () => {
  const asks = createAsks()
  const states = []
  const permit = createGuard({ unattended: true, patience: 30 }).through(asks.ask)
  const first = permit({ title: 'x', detail: 'x' }, signal(), (state) => states.push(state))
  assert.ok(asks.list[0].until > Date.now() - 100)
  assert.match(deadlineOf(asks.list[0]), /without an answer by .+ it counts as a no/)
  assert.match(writeAsk(asks.list[0]), /^x\n\nNobody may be watching/)
  assert.equal(await first, false)
  assert.equal(asks.list.length, 0)
  assert.equal(await permit({ title: 'y', detail: 'y' }, signal(), (state) => states.push(state)), false)
  assert.deepEqual(states, ['waiting', 'refused', 'refused'])

  const stop = new AbortController()
  const watched = createGuard().through(asks.ask)({ title: 'z', detail: 'z' }, stop.signal)
  assert.equal(asks.list[0].until, undefined)
  assert.equal(deadlineOf(asks.list[0]), undefined)
  stop.abort()
  assert.equal(await watched, false)
})

test('"until the reply ends" is not enough once the user wants to confirm everything', async () => {
  let mode = 'normal'
  let count = 0
  const consent = createConsent(async () => (count++, 'all'), createGuard({ mode: () => mode }))
  const one = { title: 'x', detail: 'x' }
  assert.ok(await consent(one, signal()) && await consent(one, signal()))
  assert.equal(count, 1)
  mode = 'ask'
  await consent(one, signal())
  await consent({ ...one, routine: true }, signal())
  assert.equal(count, 3)
  mode = 'full'
  assert.equal(await consent(one, signal()), true)
  assert.equal(await consent(one, AbortSignal.abort()), false)
  assert.equal(count, 3)
})

test('with usual permissions only risky steps ask, and every step stays in the chat in its order', async (t) => {
  const { hub, asks, say, make } = space(t)(async (request, use) => {
    await use('read_skill', { name: 'none' })
    await use('schedule_workflow', { workflow: 'News', time: '08:00' })
    await use('show_status', { text: 'Working' })
    return use('create_workflow', create)
  })
  await make([add('write'), link('start', 'write')])
  const seen = []
  const answered = reply(hub, asks, false, seen)
  const last = await say('Go', { agent: 'meldbot' })
  await answered
  assert.match(last.text, /ERROR The user did not agree/)
  assert.deepEqual(seen.map(({ title, until }) => [title, until]), [['Meld Bot wants to create a workflow', undefined]])
  assert.deepEqual(deedsOf(hub).map(({ agent, kind, detail, state }) => [agent, kind, detail, state]), [
    ['meldbot', 'skill', 'none', 'failed'], ['meldbot', 'schedule_workflow', 'News', 'done'], ['meldbot', 'create_workflow', 'Notes', 'refused'],
  ])
  const [, told, refused] = deedsOf(hub)
  assert.match(told.input, /"time": "08:00"/)
  assert.match(told.result, /08:00/)
  assert.equal(refused.result, undefined)
  assert.ok(told.ended >= told.at)
})

test('asking about everything stops each step that changes something or reaches outside', async (t) => {
  const { hub, asks, api, flows, make } = space(t)(async (request, use) => {
    const said = [await use('read_skill', { name: 'none' }), await use('rename_chat', { title: 'Trip' }), await use('schedule_workflow', { workflow: 'News', time: '08:00' }), await use('create_workflow', create)]
    return said.map((text) => text.slice(0, 24)).join('|')
  })
  await make([add('write'), link('start', 'write')])
  const seen = []
  const answers = (async () => {
    await reply(hub, asks, false, seen)
    await until(() => asks.list[0]?.id !== seen[0].id)
    await reply(hub, asks, 'once', seen)
  })()
  assert.equal((await post(api, 'send', { chat: 'c', agent: 'meldbot', access: 'ask', message: { id: 'q', text: 'Go' } })).status, 200)
  await answers
  await until(() => !hub.working)
  assert.deepEqual(seen.map(({ title, once }) => [title, once]), [['Meld Bot wants to set a schedule', true], ['Meld Bot wants to create a workflow', true]])
  assert.deepEqual(seen[0].changes, [{ label: 'workflow:', value: 'News' }, { label: 'time:', value: '08:00' }])
  assert.deepEqual(deedsOf(hub).map(({ kind, state }) => [kind, state]), [['skill', 'failed'], ['title', 'done'], ['schedule_workflow', 'refused'], ['create_workflow', 'done']])
  assert.deepEqual(flows.list.map(({ name }) => name), ['News', 'Notes'])
})

test('buttons with answers need no permission and give none', async (t) => {
  const { hub, asks, api } = space(t)(async (request, use) => {
    if (request.messages.at(-1).text === 'Yes') return use('schedule_workflow', { workflow: 'News', time: '08:00' })
    await use('show_choice', { question: 'Every morning?', kind: 'confirm', options: [{ label: 'Yes' }, { label: 'No' }] })
    await use('read_skill', { name: 'none' })
    return 'Ready'
  })
  assert.equal((await post(api, 'send', { chat: 'c', agent: 'meldbot', access: 'ask', message: { id: 'q', text: 'Go' } })).status, 200)
  await until(() => !hub.working)
  assert.equal(asks.list.length, 0)
  const { messages } = hub.snapshot().chats.find(({ id }) => id === 'c')
  assert.deepEqual(deedsOf(hub).map(({ kind }) => kind), ['skill'])
  assert.ok(messages.at(-1).choice)
  assert.equal((await post(api, 'choose', { chat: 'c', message: messages.at(-1).id, picked: [0], reply: 'r' })).status, 200)
  const seen = []
  await reply(hub, asks, false, seen)
  await until(() => !hub.working)
  assert.deepEqual(seen.map(({ title }) => title), ['Meld Bot wants to set a schedule'])
  assert.equal(deedsOf(hub).at(-1).state, 'refused')
  assert.equal(hub.snapshot().chats.find(({ id }) => id === 'c').access, 'ask')
})

test('while a program waits for a yes, the chat says it works, and a refused step ends there', async (t) => {
  const { hub, say } = space(t)(async (request) => {
    for (const state of ['waiting', 'refused']) {
      request.onAction({ id: state, kind: 'command', detail: state, state })
      await until(() => Object.values(hub.snapshot().turns)[0].actions?.some(({ detail }) => detail === state))
    }
    return Object.values(hub.snapshot().turns)[0].actions.map(({ detail, state }) => `${detail}: ${state}`).join(', ')
  })
  assert.equal((await say('Go', { agent: 'meldbot' })).text, 'waiting: working, refused: failed')
})

test('full access asks about nothing, hides nothing, and lasts over a restart with the whole trail', async (t) => {
  const serve = space(t)
  const act = async (request, use) => (request.place.agent === 'meldbot' ? use('create_workflow', create) : 'Hello')
  const first = serve(act)
  const seen = []
  first.hub.subscribe((event) => seen.push(...event?.asks ?? []))
  assert.equal((await post(first.api, 'send', { chat: 'c', agent: 'meldbot', access: 'full', message: { id: 'q', text: 'Go' } })).status, 200)
  await until(() => !first.hub.working)
  assert.deepEqual([seen, deedsOf(first.hub).map(({ kind, state }) => [kind, state])], [[], [['create_workflow', 'done']]])
  const before = deedsOf(first.hub)
  first.close()
  const { hub } = serve(act)
  assert.deepEqual(deedsOf(hub), before)
  assert.equal(hub.snapshot().chats.find(({ id }) => id === 'c').access, 'full')
})

test('nobody but the user changes the mode, and only over a safe connection', async (t) => {
  assert.equal(COMMANDS.access.level, 'never')
  assert.equal(ACCESS.access.actions, undefined)
  const tried = []
  const { hub, api, say } = space(t)(async (request, use) => {
    tried.push((await use()).map(({ name }) => name))
    for (const [name, input] of [['access', { chat: 'c', mode: 'full' }], ['answer', { id: 'x', answer: 'once' }], ['change_app', { action: 'access', mode: 'full' }]]) tried.push(await use(name, input))
    return 'Done'
  })
  const mode = () => hub.snapshot().chats.find(({ id }) => id === 'c').access
  await say('Go', { agent: 'meldbot' })
  const [names, ...answers] = tried
  assert.ok(names.length > 3 && !names.some((name) => /access|answer|permission/.test(name)))
  assert.ok(answers.every((text) => /ERROR There is no such tool/.test(text)))
  assert.equal(mode(), undefined)

  const call = async (body, safe, command = 'access') => {
    const response = await api(new Request(`http://localhost/api/${command}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { safe })
    return response.status
  }
  assert.equal(await call({ chat: 'c', mode: 'full' }, false), 403)
  assert.equal(await call({ chat: 'c', mode: 'ask' }, false), 200)
  assert.equal(mode(), 'ask')
  assert.equal(await call({ chat: 'c', mode: 'normal' }, false), 403)
  assert.equal(await call({ chat: 'c', mode: 'root' }, true), 400)
  assert.equal(await call({ chat: 'none', mode: 'ask' }, true), 404)
  assert.equal(await call({ chat: 'c', mode: 'full' }, true), 200)
  assert.equal(mode(), 'full')
  assert.equal(await call({ chat: 'new', access: 'full', safe: true, message: { id: 'n', text: 'x' } }, false, 'send'), 403)
  assert.equal(await call({ chat: 'c', access: 'ask', message: { id: 'n2', text: 'x' } }, true, 'send'), 200)
  await until(() => !hub.working)
  assert.equal(mode(), 'full', 'a message to a chat that exists changes nothing')

  const { messages } = hub.snapshot().chats.find(({ id }) => id === 'c')
  hub.branch({ chat: 'c', after: messages.at(-1).id, copy: 'copy' })
  assert.equal(hub.snapshot().chats.find(({ id }) => id === 'copy').access, undefined, 'an agent can make a copy too')
  hub.access({ chat: 'copy', mode: 'ask' })
  hub.branch({ chat: 'copy', after: messages.at(-1).id, copy: 'copy2' })
  assert.equal(hub.snapshot().chats.find(({ id }) => id === 'copy2').access, 'ask')
  const old = { title: 'Old', messages: [{ id: '1', role: 'user', text: 'x' }, { id: '2', role: 'assistant', text: 'y' }] }
  hub.adopt({ chats: [{ ...old, id: 'free', access: 'full' }, { ...old, id: 'strict', access: 'ask' }] })
  assert.deepEqual(['free', 'strict'].map((id) => hub.snapshot().chats.find((chat) => chat.id === id).access), [undefined, 'ask'])
})

test('full access is not lent to other agents or to steps, and work in the background gets an answer in time', async (t) => {
  const guards = []
  const { hub, asks, make, chat } = space(t)(async (request, use) => {
    guards.push([request.place.agent, request.guard.full, request.guard.strict])
    if (isEditor(request)) return 'Changed.'
    if (request.messages.at(-1).by || request.messages.at(-1).note?.includes('not from the user')) return use('create_workflow', create)
    return use('request_workflow_edit', { workflow: 'News', change: 'x' })
  })
  await make([])
  hub.access({ chat: 'flow-w', mode: 'full' })
  const seen = []
  const answered = reply(hub, asks, false, seen)
  hub.send({ chat: 'c', agent: 'meldbot', message: { id: 'q', text: 'Go' } })
  await answered
  await until(() => !hub.working)
  assert.deepEqual(guards.find(([who]) => who === 'editor'), ['editor', false, false])
  assert.ok(seen[0].until > Date.now() && seen[0].until <= Date.now() + 15 * 60_000)

  for await (const _ of await chat.reply({ messages: [{ role: 'user', text: 'x' }], agent: 'meldbot', task: { id: 'step' }, access: () => 'full' }, signal())) { /* only the guard matters */ }
  assert.deepEqual(guards.at(-1), ['meldbot', false, false])
})

test('on a computer of their own agents ask about nothing there, and only what reaches outside keeps its question', async () => {
  const asked = []
  for (const mode of ['ask', 'normal', 'full']) {
    const guard = createGuard({ mode: () => mode, contained: true, unattended: true, now: () => 0 })
    const go = ({ through }, title) => through(async (request) => (asked.push([mode, request.title, request.until]), 'once'))({ title, detail: '' }, signal())
    assert.deepEqual([guard.full, guard.strict, await go(guard, 'inside'), await go(guard.outside, 'outside')], [true, false, 'once', 'once'])
  }
  assert.deepEqual(asked, ['ask', 'normal', 'full'].map((mode) => [mode, 'outside', 15 * 60_000]))
})

test('a private token still needs the user when agents have a computer of their own', async () => {
  const asked = []
  const guard = createGuard({ mode: () => 'full', contained: true })
  const answer = await guard.through(async (request) => (asked.push(request.title), 'once'))({ title: 'token', detail: '', enter: async () => {} }, signal())
  assert.equal(answer, 'once')
  assert.deepEqual(asked, ['token'])
})

test('a server in containers has no modes, and agents there change the app and create workflows without a question', async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-contained-'))
  const did = []
  const guards = []
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async ({ place, tools, guard }) => (async function* () {
      guards.push([place.agent, guard.full, guard.strict])
      const use = async (name, input) => {
        const response = await fetch(tools.url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) })
        const { result } = await response.json()
        did.push(Boolean(result.isError))
      }
      if (place.chat === 'c') {
        await use('change_app', { action: 'save_skill', skill: 'Spanish', about: 'For Spanish.', text: 'Correct every mistake.' })
        await use('change_app', { action: 'set_instructions', instructions: 'Be brief.' })
        await use('change_app', { action: 'remove_skill', skill: 'Spanish' })
        await use('change_app', { action: 'remove_chat', chat: 'old' })
        await use('create_workflow', { name: 'Notes' })
      }
      yield 'Done'
    })(),
  }
  const open = (env) => createBackend({ folder, accounts: () => [provider], env })
  const statusOf = async (backend) => (await backend.api(new Request('http://localhost/api/status'))).json()
  const own = open({})
  assert.equal((await statusOf(own)).modes, true)
  own.close()
  const backend = open({ MELDBOT_COMPUTER: 'http://127.0.0.1:1/mcp' })
  t.after(() => {
    backend.close()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  assert.equal((await statusOf(backend)).modes, false)
  const seen = []
  backend.hub.subscribe((event) => seen.push(...event?.asks ?? []))
  const say = async (chat, agent) => {
    assert.equal((await post(backend.api, 'send', { chat, agent, access: 'ask', message: { id: `q-${chat}`, text: 'Go' } })).status, 200)
    await until(() => seen.length > 0 || !backend.hub.working)
  }
  await say('old', 'meldbot')
  await say('c', 'meldbot')
  assert.deepEqual(seen, [])
  assert.deepEqual(did, [false, false, false, false, false])
  assert.ok(guards.every(([, full, strict]) => full && !strict))
  assert.ok(!backend.hub.snapshot().chats.some(({ id, removed }) => id === 'old' && !removed))
  assert.deepEqual(backend.hub.snapshot().workflows.map(({ name }) => name), ['Notes'])
})

test('agents hear of the modes only where there are any', () => {
  const names = (computer) => describeSettings({ status: { agents: {}, providers: [], shared: { skills: [] } }, facts: { computer }, accounts: {} }).map(({ name }) => name).filter((name) => name.startsWith('Permissions'))
  assert.deepEqual([names(false), names(true)], [['Permissions in a chat'], ['Permissions']])
})

test('a chat keeps no secrets of an action, and only the beginning of what is long', async (t) => {
  const TOKEN = 'made-up-token-0123456789'
  const tokens = {
    held: async () => [{ name: 'Bank', about: '', hosts: ['bank.example'], reveal: true }],
    reveal: async () => ({ value: TOKEN }),
    use: async () => ({ status: 200, headers: {}, text: `token=${TOKEN} ${'x'.repeat(5000)}` }),
  }
  const { hub, say } = space(t)(async (request, use) => {
    await use('reveal_token', { token: 'Bank' })
    await use('use_token', { token: 'Bank', url: 'https://bank.example/', headers: { 'x-api-key': 'abc-secret' }, body: `password=hunter2&note=${TOKEN}` })
    return 'Done'
  }, { tokens })
  await say('Go', { agent: 'meldbot' })
  const deeds = deedsOf(hub)
  assert.deepEqual(deeds.map(({ kind, state }) => [kind, state]), [['reveal_token', 'done'], ['token', 'done']])
  assert.equal(deeds[0].result, undefined)
  assert.equal(deeds[1].cut, true)
  assert.ok(deeds[1].result.length <= LIMITS.text)
  const text = JSON.stringify(hub.snapshot())
  for (const secret of [TOKEN, 'abc-secret', 'hunter2']) assert.ok(!text.includes(secret), secret)
})

test('what looks like a secret is hidden also when nobody has told us about it', () => {
  const secrets = [
    ['curl -H "Authorization: Bearer abc.def-123" https://x.example', 'abc.def-123'],
    ['curl -u ann:hunter2 https://x.example', 'hunter2'],
    ['git clone https://ann:hunter2@git.example/x', 'hunter2'],
    ['export API_KEY=hunter2', 'hunter2'],
    ['{"password": "hunter2 and more"}', 'hunter2 and more'],
    ['mysql --password hunter2 db', 'hunter2'],
    ['Set-Cookie: session=hunter2; Path=/', 'hunter2'],
    ['use sk-abc123def456ghi789 here', 'sk-abc123def456ghi789'],
    ['ghp_abcdefghij0123456789', 'ghp_abcdefghij0123456789'],
    ['hvs.CAESIabcdefghij0123', 'hvs.CAESIabcdefghij0123'],
    ['-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----', '\nabc\n'],
  ]
  for (const [text, secret] of secrets) assert.ok(redact(text).includes('•••') && !redact(text).includes(secret), redact(text))
  for (const text of ['ls -la', 'npm run build -- --watch', 'https://example.com/a?b=c', 'The key to success is work.']) assert.equal(redact(text), text)
})

test('the trail keeps a refusal, counts its size and forgets unknown fields of a device', () => {
  const all = new Map()
  const record = createTrail({ report: (deed) => all.set(deed.id, deed), now: () => 5 })
  record({ id: 'late', agent: 'meldbot', state: 'done' })
  assert.equal(all.size, 0, 'an end without a beginning says nothing')
  record({ id: '1', agent: 'meldbot', kind: 'command', detail: 'rm\n x', state: 'waiting', input: 'rm x' })
  record({ id: '1', agent: 'meldbot', state: 'refused' })
  record({ id: '1', agent: 'meldbot', state: 'failed', result: 'denied' })
  assert.deepEqual(all.get('1'), { id: '1', agent: 'meldbot', kind: 'command', detail: 'rm x', at: 5, state: 'refused', input: 'rm x', ended: 5 })
  for (let i = 0; i < 80; i++) record({ id: `b${i}`, agent: 'meldbot', kind: 'command', state: 'done', result: 'y'.repeat(3000) })
  const total = [...all.values()].reduce((sum, { input = '', result = '' }) => sum + input.length + result.length, 0)
  assert.ok(total <= LIMITS.reply)
  assert.deepEqual(readDeeds([{ id: 'a', agent: 'b', kind: 'c', detail: 1, state: 'waiting', at: 'x', evil: 1, input: 5, result: 'r', cut: true, ended: 3 }, { id: 1 }]),
    [{ id: 'a', agent: 'b', kind: 'c', detail: '1', at: 0, state: 'failed', ended: 3, result: 'r', cut: true }])
  assert.throws(() => showGiven({ x: 'a\u200bb' }), /invisible/)
  assert.match(showGiven({ x: 'word '.repeat(5000) })[0].value, /\[… \d+\]$/)
})

test('an action stands where the agent did it, not where it was heard of', () => {
  let ids = 0
  const timeline = createTimeline({ newId: () => `m${++ids}`, now: () => 1 })
  const deed = (id, more) => ({ id, agent: 'meldbot', kind: 'command', detail: id, state: 'working', at: 1, ...more })
  timeline.act(deed('a', { marked: true }))
  timeline.apply('First I look.')
  timeline.apply({ step: true })
  timeline.apply({ action: 'a' })
  timeline.act(deed('a', { marked: true, state: 'done' }))
  timeline.apply({ action: 'b' })
  timeline.act(deed('b', { marked: true }))
  timeline.act(deed('helper'))
  timeline.apply('Then I tell.')
  timeline.act(deed('late', { marked: true }))
  const { messages } = timeline.finish()
  assert.deepEqual(messages.map(({ text, deeds }) => text || deeds.map(({ id, state }) => `${id} ${state}`)), [
    'First I look.', ['a done', 'b failed', 'helper failed', 'late failed'], 'Then I tell.',
  ])
})

test('the chat shows actions under readable names, long runs folded, and never as a message', () => {
  const deed = (id, state = 'done') => ({ id, agent: 'meldbot', kind: 'command', detail: id, state, at: 1 })
  const rows = gather([{ id: '1', role: 'user', text: 'x', delivery: 'received' }, { id: '2', role: 'assistant', text: '', deeds: [deed('a')] }, { id: '3', role: 'assistant', text: '', deeds: [deed('b')] }, { id: '4', role: 'assistant', text: 'y' }])
  assert.deepEqual(rows.map(({ id, deeds }) => [id, deeds?.length]), [['1', undefined], ['2', 2], ['4', undefined]])
  const many = Array.from({ length: 10 }, (_, i) => deed(String(i)))
  assert.deepEqual([foldAt(many.slice(0, 4)), foldAt(many), foldAt([deed('w', 'waiting'), ...many]), foldAt([...many, deed('w', 'working')])], [4, 10, 0, 10])
  const chat = { id: 'c', title: '', updatedAt: 1, messages: [rows[0], { id: '2', role: 'assistant', text: '', deeds: [deed('a')] }, { id: '3', role: 'assistant', text: '', deeds: [deed('b')] }] }
  assert.equal(replyView(chat).canRetry, true)
  assert.equal(statusOf({ accepted: true, writing: true, tail: [{ id: '1', role: 'assistant', text: 'So' }, { id: '2', role: 'assistant', text: '', deeds: [deed('a')] }] }, 'meldbot', String), 'Writing the reply')
})

test('everything an agent can do has a name, an icon and a text in both languages', (t) => {
  t.after(() => setLanguage('en'))
  const own = ['read_skill', 'rename_chat', 'list_files', 'read_file', 'write_file', 'delete_file', 'show_image', 'use_token', 'reveal_token', 'request_token', 'open_locked_file', 'find_app_action', 'use_app', 'list_tasks', 'start_task', 'read_task', 'message_task', 'stop_task', 'archive_task', 'show_task_pictures', 'read_app', 'create_workflow', 'run_workflow', 'schedule_workflow', 'request_workflow_edit', 'read_workflow', 'edit_file', 'remove_file', 'try_step', 'test_workflow', 'clear_memory', 'read_run']
  const kinds = own.map((tool) => describeOwn(tool, {}).kind)
  setLanguage('pl')
  for (const kind of [...kinds, ...COMMANDS_OF_THE_APP, 'command', 'browser', 'search', 'files', 'make_image']) {
    assert.notEqual(nameDeed({ kind }), ui['Other action'], kind)
    assert.notEqual(nameDeed({ kind, state: 'done' }), nameDeed({ kind }), kind)
    assert.ok(iconOf({ kind }), kind)
  }
  assert.equal(nameDeed({ kind: 'from_a_newer_server' }), ui['Other action'])
  assert.equal(iconOf({ kind: 'constructor' }), 'tool')
  for (const tool of [...own, 'other']) {
    const title = `Meld Bot ${titleOf(tool, {})}`
    assert.notEqual(fromServer(title), title)
  }
  assert.equal(titleOf('write_file', { path: 'main.py' }), titleOf('edit_file', {}))
  assert.deepEqual(describeOwn('write_file', { path: 'main.py' }), { kind: 'edit_workflow', detail: 'main.py' })
  assert.deepEqual(describeOwn('change_app', { action: 'open_thread', title: 'Trip' }), { kind: 'open_thread', detail: 'Trip' })
  assert.deepEqual([describeOwn('express', {}), describeOwn('unknown', null)], [null, { kind: 'tool', detail: 'unknown' }])
  assert.ok(isRoutine('use_token') && isRoutine('schedule_workflow') && !isRoutine('read_file') && !isRoutine('use_app'))
  for (const { mode, name, about } of modes) assert.ok(ui[name] && ui[about] && nameOfMode(mode) === name)
  for (const text of Object.values(deedStates)) assert.ok(ui[text], text)
  assert.ok(isWiderHere('full', 'ask') && !isWiderHere('ask', 'normal'))
})

test('devices see a new mode at once and take it back when the server refuses', async (t) => {
  const server = space(t)(async () => 'ok')
  const { net, device } = devices(t, server)
  const mirror = await device()
  mirror.send({ chat: 'c', agent: 'meldbot', think: false, access: 'ask', message: { id: 'q', role: 'user', text: 'Hey' } })
  assert.equal(mirror.read().chats.find(({ id }) => id === 'c').access, 'ask')
  await until(() => mirror.read().chats.find(({ id }) => id === 'c')?.messages.length === 2)
  const mode = () => mirror.read().chats.find(({ id }) => id === 'c').access ?? 'normal'
  assert.equal(mode(), 'ask')
  net.api = (request) => server.api(request, { safe: false })
  const refused = mirror.access('c', 'full')
  assert.equal(mode(), 'full')
  await assert.rejects(refused, { code: 'forbidden' })
  assert.equal(mode(), 'ask')
  net.api = server.api
  await mirror.access('c', 'normal')
  await until(() => mode() === 'normal')
  await assert.rejects(mirror.access('none', 'ask'), { code: 'not-found' })
})

/** One reply of a provider on a fake program, with what was asked and what the chat was told. */
async function play(t, make, code, { mode = 'normal', answer = 'once', ...options } = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-access-'))
  const asked = []
  const provider = make({ folder, computer: 'http://gateway:8931/mcp', ask: async ({ title, detail }) => (asked.push([title, detail]), answer), command: () => process.execPath, before: ['-e', code, '--'], ...options })
  t.after(() => {
    provider.stop?.()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const told = []
  const request = {
    chat: '', place: { chat: 'c', agent: 'meldbot' }, messages: [{ role: 'user', text: 'go', files: [] }], think: false, instructions: 'x',
    guard: createGuard({ mode: () => mode }), mark: (id) => ({ action: id }), onAction: (one) => told.push(one),
  }
  const parts = []
  for await (const part of await provider.reply(request, { model: 'm' }, signal())) parts.push(part)
  return { asked, told, parts, said: parts.filter((part) => typeof part === 'string').join('') }
}
const CLAUDE = `
const send = (m) => console.log(JSON.stringify(m))
const use = (id, name, input) => {
  send({ type: 'assistant', message: { content: [{ type: 'text', text: 'Now ' + id }, { type: 'tool_use', id, name, input }] } })
  send({ type: 'control_request', request_id: 'r' + id, request: { subtype: 'can_use_tool', tool_name: name, tool_use_id: id, input } })
}
const calls = [['1', 'WebSearch', { query: 'weather' }], ['2', 'mcp__meldbot_computer__shell', { command: 'ls' }]]
const got = []
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line)
  if (message.type === 'user') return use(...calls[0])
  if (message.type !== 'control_response') return
  const { behavior } = message.response.response
  got.push(behavior)
  send({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: calls[got.length - 1][0], is_error: behavior !== 'allow', content: [{ type: 'text', text: 'came back' }] }] } })
  if (calls[got.length]) use(...calls[got.length])
  else send({ type: 'result', subtype: 'success', result: got.join() })
})`

test('Claude asks about the search and its own computer only when everything needs a yes', async (t) => {
  const normal = await play(t, createClaude, CLAUDE)
  assert.deepEqual([normal.asked, normal.said.endsWith('allow,allow')], [[], true])
  assert.deepEqual(normal.parts.filter((part) => typeof part !== 'string').map((part) => part.action ?? 'step'), ['step', '1', 'step', '2'])
  assert.deepEqual(normal.told.filter(({ id }) => id === '2').map(({ state, input, result }) => [state, input, result]), [['working', 'ls', undefined], ['done', undefined, 'came back']])
  const strict = await play(t, createClaude, CLAUDE, { mode: 'ask', answer: false })
  assert.deepEqual(strict.asked, [['Claude: WebSearch', '{\n  "query": "weather"\n}'], ['Claude: shell', 'ls']])
  assert.ok(strict.said.endsWith('deny,deny'))
  assert.deepEqual(strict.told.filter(({ id }) => id === '2').map(({ state }) => state), ['working', 'waiting', 'waiting', 'refused', 'failed'])
  const full = await play(t, createClaude, CLAUDE, { mode: 'full', computer: undefined })
  assert.deepEqual([full.asked, full.said.endsWith('allow,allow')], [[], true])
})

const CODEX = `
const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
const threadId = 't'
const item = { type: 'mcpToolCall', id: '1', server: 'meldbot_computer', tool: 'shell', arguments: { command: 'ls' } }
let start
const got = []
const about = { codex_approval_kind: 'mcp_tool_call', tool_name: 'shell', tool_params: { command: 'ls' } }
const questions = [['meldbot_computer', about], ['meldbot_computer', {}], ['other', about]]
const next = () => send({ id: 'q' + got.length, method: 'mcpServer/elicitation/request', params: { threadId, serverName: questions[got.length][0], _meta: questions[got.length][1] } })
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  if (method === 'account/read') send({ id, result: { account: { type: 'chatgpt' } } })
  else if (method === 'config/read') send({ id, result: { config: {} } })
  else if (method === 'thread/start') { start = params; send({ id, result: { thread: { id: threadId } } }) }
  else if (method === 'turn/start') {
    send({ id, result: { turn: { id: 'u' } } })
    send({ method: 'item/started', params: { threadId, item } })
    next()
  } else if (String(id).startsWith('q')) {
    got.push(result.action)
    if (questions[got.length]) return next()
    send({ method: 'item/completed', params: { threadId, item: { ...item, status: got[0] === 'accept' ? 'completed' : 'failed', result: { content: [{ type: 'text', text: 'came back' }] } } } })
    send({ method: 'item/completed', params: { threadId, item: { type: 'commandExecution', id: '2', command: 'ls', aggregatedOutput: 'a', exitCode: 2, status: 'completed' } } })
    send({ method: 'item/completed', params: { threadId, item: { type: 'imageGeneration', id: '3', revisedPrompt: 'a cat', status: 'completed' } } })
    send({ method: 'item/completed', params: { threadId, item: { type: 'agentMessage', id: '4', text: JSON.stringify({ got, search: start.config.web_search }) } } })
    send({ method: 'turn/completed', params: { threadId, turn: { status: 'completed' } } })
  } else if (id !== undefined) send({ id, result: {} })
})`

test('Codex asks about its own computer by the mode, and searches the web only where nobody has to agree', async (t) => {
  const answerOf = ({ said }) => JSON.parse(said.slice(said.indexOf('{')))
  const normal = await play(t, createChatGPT, CODEX)
  assert.deepEqual([normal.asked, answerOf(normal)], [[], { got: ['accept', 'decline', 'decline'], search: 'live' }])
  assert.deepEqual(normal.told.filter(({ state }) => state === 'done').map(({ kind, input, result }) => [kind, input, result]), [
    ['command', 'ls', 'came back'], ['command', 'ls', 'a\nexit code 2'], ['make_image', 'a cat', undefined],
  ])
  const strict = await play(t, createChatGPT, CODEX, { mode: 'ask', answer: false })
  assert.deepEqual([strict.asked, answerOf(strict)], [[['ChatGPT: shell', 'ls']], { got: ['decline', 'decline', 'decline'], search: 'disabled' }])
  assert.deepEqual(strict.told.filter(({ id }) => id === '1').map(({ state }) => state), ['working', 'waiting', 'waiting', 'refused', 'failed'])
  assert.deepEqual((await play(t, createChatGPT, CODEX, { mode: 'full' })).asked, [])
})

const ACP = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const options = [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }]
const update = (update) => send({ method: 'session/update', params: { sessionId: 's', update } })
let server, prompt
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  const call = { toolCallId: '1', title: 'shell', kind: 'other', name: 'call_mcp_tool', rawInput: { ServerName: server, ToolName: 'shell', Arguments: { command: 'ls' } } }
  if (method === 'session/new') { server = params.mcpServers[0].name; send({ id, result: { sessionId: 's' } }) }
  else if (method === 'session/prompt') {
    prompt = id
    update({ sessionUpdate: 'tool_call', status: 'pending', ...call })
    send({ id: 'p', method: 'session/request_permission', params: { sessionId: 's', toolCall: call, options } })
  } else if (id === 'p') {
    const { optionId } = result.outcome
    update({ sessionUpdate: 'tool_call_update', toolCallId: '1', status: optionId === 'yes' ? 'completed' : 'failed', content: [{ type: 'content', content: { type: 'text', text: 'came back' } }] })
    update({ sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text: optionId } })
    send({ id: prompt, result: { stopReason: 'end_turn' } })
  } else if (id !== undefined) send({ id, result: {} })
})`

test('an ACP agent asks about its own computer only when everything needs a yes', async (t) => {
  const make = ({ before, ...options }) => createAcpProvider({ id: 'x', label: 'Agent', args: before, ...options })
  const normal = await play(t, make, ACP)
  assert.deepEqual([normal.asked, normal.said], [[], 'yes'])
  const strict = await play(t, make, ACP, { mode: 'ask', answer: false })
  assert.deepEqual(strict.asked.map(([title]) => title), ['Agent: shell'])
  assert.ok(strict.told.some(({ id, state }) => id === '1' && state === 'refused'))
  assert.deepEqual((await play(t, make, ACP, { mode: 'full' })).asked, [])
})

test('what was typed into a page and what the page says do not get into the chat', () => {
  const tool = 'mcp__meldbot_computer__browser_type'
  assert.deepEqual(inputOf(tool, { element: 'Password', text: 'hunter2', key: 'h', values: ['a'], fields: [{ name: 'Pin', value: '1234' }] }), { element: 'Password', text: '•••', key: '•••', fields: [{ name: 'Pin', value: '•••' }] })
  assert.deepEqual(inputOf(tool, { key: 'Enter' }), { key: 'Enter' })
  assert.equal(inputOf('Bash', { command: 'ls' }), 'ls')
  assert.equal(resultOf(tool, [{ text: '- Page URL: https://x.example\n- Page Title: X\nValue: hunter2' }]), '- Page URL: https://x.example\n- Page Title: X')
  assert.equal(resultOf('Bash', 'all'), 'all')
})
