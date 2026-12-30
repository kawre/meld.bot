// Skills, instructions for everyone and messages between agents, through the real tool server.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createEnding } from '../core/ending.js'
import { createHub } from '../core/hub.js'
import { calledSkill, parseSkill, readSkills, slugOf } from '../core/skills.js'
import { isUnnamed, titleOf } from '../core/title.js'
import { createSettings } from '../server/settings.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'

const memory = (state = { values: {} }) => ({ load: () => state, save: (next) => void (state = next) })
const skill = (name, more) => ({ id: slugOf(name), name, about: `When ${name}`, text: `Steps of ${name}`, ...more })
const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))

/** One request to Meldbot's tools, the way a program sends it. */
async function rpc({ url }, method, params, init) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    ...init,
  })
  if (!response.ok) return { status: response.status }
  const text = await response.text()
  return JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text).result
}
const use = async (tools, name, input) => {
  const { content, isError } = await rpc(tools, 'tools/call', { name, arguments: input })
  return isError ? `ERROR ${content[0].text}` : content[0].text
}

/** An account whose agents do what the test says: `act(request)` returns the reply. */
function stage(t, act, settings = memory(), options) {
  const calls = []
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async (request, _config, signal) => {
      calls.push(request)
      return (async function* () {
        yield await act(request, signal)
      })()
    },
  }
  const tools = createTools(options)
  t.after(() => tools.close())
  const chat = createChat({ providers: [provider], settings, tools })
  async function run(text, agent = 'meldbot', signal = new AbortController().signal) {
    const actions = []
    const parts = []
    const feelings = []
    const titles = []
    const statuses = []
    const reply = await chat.reply({ chat: 'c', messages: [{ role: 'user', text }], agent }, signal, { action: (one) => actions.push(one), feeling: (...one) => feelings.push(one), status: (...one) => statuses.push(one), title: (one) => titles.push(one) && one !== 'Refused' })
    for await (const part of reply) parts.push(part)
    return { parts, actions, feelings, titles, statuses, said: parts.filter((part) => typeof part === 'string').join('') }
  }
  return { chat, calls, run }
}
const who = ({ place }) => place.agent

test('a skill has a name to type, and a SKILL.md file from elsewhere becomes one', () => {
  assert.equal(slugOf('  Weekly menu! '), 'weekly-menu')
  const skills = [skill('Weekly menu')]
  assert.equal(calledSkill(skills, '/weekly-menu for two')?.name, 'Weekly menu')
  assert.equal(calledSkill(skills, 'about /weekly-menu'), undefined)
  assert.equal(calledSkill(skills, '/other'), undefined)
  assert.deepEqual(parseSkill('---\nname: weekly-menu\ndescription: >\n  Plans meals.\n  Use on Sundays.\nlicense: MIT\n---\n\n# Menu\n1. Ask\n'),
    { name: 'Weekly menu', about: 'Plans meals. Use on Sundays.', text: '# Menu\n1. Ask' })
  assert.deepEqual(parseSkill('---\r\nname: "a"\r\ndescription: \'b\'\r\n---\r\nText'), { name: 'A', about: 'b', text: 'Text' })
  assert.deepEqual(parseSkill('Only text', 'my_notes.md'), { name: 'My notes', about: '', text: 'Only text' })
})

test('an incomplete or repeated skill is not saved', () => {
  for (const wrong of ['x', [null], [skill('A', { text: ' ' })], [skill('A', { name: '!!' })], [skill('A', { id: '../x' })]]) {
    assert.throws(() => readSkills(wrong), { code: 'invalid' })
  }
  assert.throws(() => readSkills([skill('A b'), skill('a B', { id: 'other' })]), /already a skill named "a B"/)
})

test('everyone gets the shared instructions and skills, and private ones reach only their agent', async (t) => {
  const { chat, calls, run } = stage(t, () => 'ok')
  chat.share({ notes: 'Be brief', skills: [skill('Menu'), skill('Letter')], rev: 0 })
  chat.assign({ meldbot: { provider: 'a', model: '', notes: 'Use tabs', skills: [skill('Review'), skill('Menu', { about: 'My own menu' })] } })
  await run('Hey', 'meldbot')
  await run('Hey', 'meldbot')
  const [byte, luna] = calls.map(({ instructions }) => instructions)
  assert.match(byte, /all agents: Be brief[\s\S]*Use tabs[\s\S]*- Review: When Review\n- Menu: My own menu\n- Letter/)
  assert.doesNotMatch(byte, /When Menu|Steps of/, 'the private one replaces the global one, and texts wait until they are read')
  assert.match(luna, /- Menu: When Menu/)
  assert.doesNotMatch(luna, /Review|Use tabs/)
  // An older app that knows nothing about skills does not erase them.
  chat.assign({ meldbot: { provider: 'a', model: '', notes: 'New' } })
  assert.equal(chat.status().agents.meldbot.skills.length, 2)
  assert.throws(() => chat.share({ notes: 'Late', rev: 0 }), { code: 'conflict' })
  assert.equal(chat.status().shared.notes, 'Be brief')
})

test('shared instructions survive a restart of the server', (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-skills-'))
  const open = () => {
    const store = openStore(folder)
    return { store, chat: createChat({ providers: [], settings: createSettings({ store, providers: [] }) }) }
  }
  const first = open()
  first.chat.share({ notes: 'Be brief', skills: [skill('Menu')] })
  first.store.close()
  const second = open()
  t.after(() => {
    second.store.close()
    rmSync(folder, { recursive: true, force: true })
  })
  assert.deepEqual(second.chat.status().shared, { notes: 'Be brief', skills: [skill('Menu')], rev: 1 })
})

test('an agent reads a skill when it needs it, and one asked for with a slash comes along at once', async (t) => {
  const { chat, calls, run } = stage(t, ({ tools }) => use(tools, 'read_skill', { name: 'menu' }))
  chat.share({ skills: [skill('Menu')] })
  const { said, actions } = await run('Plan meals')
  assert.equal(said, 'Steps of Menu')
  assert.deepEqual(actions.map(({ agent, kind, detail, state }) => [agent, kind, detail, state]), [['meldbot', 'skill', 'Menu', 'done']])
  await run('/menu for two')
  assert.match(calls[1].messages.at(-1).text, /^\/menu for two[\s\S]*use the skill "Menu"\.[^\n]*:\nSteps of Menu$/)
})

test('without tools, skills are written out in the instructions', async () => {
  let given
  const provider = { id: 'a', label: 'A', fields: [], reply: async ({ instructions }) => ((given = instructions), (async function* () { yield 'ok' })()) }
  const chat = createChat({ providers: [provider], settings: memory() })
  chat.share({ skills: [skill('Menu')] })
  for await (const _ of await chat.reply({ messages: [{ role: 'user', text: 'x' }], agent: 'meldbot' }, new AbortController().signal));
  assert.match(given, /## Menu\nWhen: When Menu\nSteps of Menu/)
  assert.doesNotMatch(given, /message_agent|read_skill/)
})

test('an agent messages another one, which remembers the exchange and may ask one more', async (t) => {
  const { calls, run } = stage(t, async (request) => {
    const { tools, messages } = request
    if (who(request) === 'meldbot') return `${await use(tools, 'message_agent', { agent: 'Luna', message: 'Name it' })} / ${await use(tools, 'message_agent', { agent: 'meldbot', message: 'Shorter' })}`
    if (who(request) === 'meldbot') return `${await use(tools, 'message_agent', { agent: 'meldbot', message: 'x' })}`
    return messages.at(-1).text.includes('Shorter') ? 'Bo' : `Bob, and Atlas: ${await use(tools, 'message_agent', { agent: 'meldbot', message: 'Check' })}`
  })
  const { said, parts, actions } = await run('Name my dog')
  assert.equal(said, 'Bob, and Atlas: ERROR You cannot message this agent now. / Bo', 'nobody can ask someone who is waiting for them')
  const last = parts.findLast(({ team }) => team).team
  assert.deepEqual(last.map(({ from, agent, task, state }) => [from, agent, task, state]), [
    ['meldbot', 'meldbot', 'Name it', 'done'], ['meldbot', 'meldbot', 'Check', 'done'], ['meldbot', 'meldbot', 'Shorter', 'done'],
  ])
  assert.deepEqual(actions.filter(({ target }) => target === 'meldbot').map(({ agent, state }) => [agent, state]), [['meldbot', 'working'], ['meldbot', 'done']])
  const second = calls.filter((request) => who(request) === 'meldbot')[1].messages.map(({ role, text }) => `${role}: ${text.slice(0, 200)}`)
  assert.equal(second.length, 4)
  assert.match(second[1], /Message from byte[\s\S]*Name it/)
  assert.match(second[2], /assistant: Bob/)
  assert.doesNotMatch(calls.find((request) => who(request) === 'meldbot').instructions, /luna|meldbot: /i, 'the last one in the chain has nobody to ask')
})

test('messages in one reply have a limit, and a failure is told to the asking agent', async (t) => {
  let sent = 0
  const { run } = stage(t, async (request) => {
    if (who(request) !== 'meldbot') {
      if (++sent === 1) throw new Error('broken')
      return 'ok'
    }
    const replies = []
    for (let i = 0; i < 9; i++) replies.push(await use(request.tools, 'message_agent', { agent: 'meldbot', message: `m${i}` }))
    return replies.join('|')
  })
  const { said, parts } = await run('Go')
  assert.match(said, /^ERROR The connection was interrupted\.\|(ok\|){7}ERROR No more messages/)
  assert.equal(parts.findLast(({ team }) => team).team[0].state, 'failed')
})

test('members of the lead\'s team can message one another, and the lead only hands out work', async (t) => {
  const { run, calls } = stage(t, async (request) => {
    if (request.profile === 'meldbot') return '{"message":"On it","tasks":[{"agent":"byte","task":"Code"}]}'
    if (request.profile === 'meldbot-wynik') return 'Together'
    if (who(request) === 'meldbot') return use(request.tools, 'message_agent', { agent: 'meldbot', message: 'Text?' })
    return 'Text'
  })
  const { parts, actions, said } = await run('Page', 'meldbot')
  assert.equal(said, 'On itTogether')
  assert.deepEqual(parts.findLast(({ team }) => team).team.map(({ from, agent, state, text }) => [from, agent, state, text]),
    [[undefined, 'meldbot', 'done', 'Text'], ['meldbot', 'meldbot', 'done', 'Text']])
  assert.deepEqual(actions.map(({ agent, target, state }) => [agent, target, state]),
    [['meldbot', 'meldbot', 'working'], ['meldbot', 'meldbot', 'working'], ['meldbot', 'meldbot', 'done'], ['meldbot', 'meldbot', 'done']])
  assert.doesNotMatch(calls[0].instructions, /message_agent/)
  assert.match(await use(calls[0].tools, 'message_agent', { agent: 'meldbot', message: 'x' }), /^ERROR The reply has ended/)
})

test('only the tools used often are loaded up front, and the rest stay on the list', async (t) => {
  const tools = createTools()
  t.after(() => tools.close())
  const link = await tools.open('c|byte', { list: [{ name: 'often' }, { name: 'seldom', rare: true }], call: async (tool) => `${tool} done` })
  assert.deepEqual((await rpc(link, 'tools/list')).tools, [{ name: 'often', _meta: { 'antigravity/alwaysLoad': true } }, { name: 'seldom' }])
  assert.equal(await use(link, 'seldom', {}), 'seldom done')
})

test('a new day changes the message and not the instructions, which would start a new session', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-28T23:59:00Z') })
  const { run, calls } = stage(t, () => 'Ok.')
  await run('Today')
  t.mock.timers.setTime(Date.parse('2026-12-29T00:01:00Z'))
  await run('Tomorrow')
  assert.equal(calls[0].instructions, calls[1].instructions)
  assert.deepEqual(calls.map(({ messages }) => messages.at(-1).note), ['2026-12-28', '2026-12-29'].map((day) => `[From Meldbot: today's date is ${day}.]`))
})

test('between replies a program keeps its connection to the tools, but cannot use them', async (t) => {
  const tools = createTools()
  t.after(() => tools.close())
  const used = []
  const desk = (name) => ({ list: [{ name }], call: async (tool) => used.push(tool) && `${name} done` })
  const notify = async ({ url }, method) => (await fetch(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method }) })).status
  const names = async (link) => (await rpc(link, 'tools/list')).tools.map(({ name }) => name)

  const first = await tools.open('c|byte', desk('one'))
  assert.equal(await use(first, 'one', {}), 'one done')
  first.close()
  assert.equal(await notify(first, 'notifications/roots/list_changed'), 202)
  assert.equal((await rpc(first, 'initialize', { protocolVersion: '2025-06-18' })).protocolVersion, '2025-06-18')
  assert.deepEqual(await rpc(first, 'ping'), {})
  assert.deepEqual(await names(first), ['one'])
  assert.match(await use(first, 'one', {}), /^ERROR The reply has ended/)
  assert.deepEqual(used, ['one'])

  const second = await tools.open('c|byte', desk('two'))
  first.close()
  assert.equal(second.url, first.url)
  assert.deepEqual(await names(second), ['two'])
  assert.equal(await use(second, 'two', {}), 'two done')
})

test('the tool server speaks the protocol, keeps the connection alive and lets no page in', async (t) => {
  const seen = {}
  const { run } = stage(t, async (request) => {
    const { tools } = request
    if (who(request) === 'meldbot') return pause(60).then(() => 'slow')
    seen.hello = await rpc(tools, 'initialize', { protocolVersion: '2025-06-18' })
    seen.list = await rpc(tools, 'tools/list')
    seen.page = await rpc(tools, 'tools/list', {}, { headers: { origin: 'https://example.com' } })
    seen.wrong = await rpc({ url: tools.url.slice(0, -1) }, 'tools/list')
    seen.get = (await fetch(tools.url)).status
    const response = await fetch(tools.url, { method: 'POST', headers: { accept: 'text/event-stream' }, body: JSON.stringify({ id: 1, method: 'tools/call', params: { name: 'message_agent', arguments: { agent: 'meldbot', message: 'x' } } }) })
    seen.stream = await response.text()
    seen.url = tools.url
    return 'ok'
  }, memory(), { beat: 10 })
  await run('Go')
  assert.equal(seen.hello.protocolVersion, '2025-06-18')
  assert.deepEqual(seen.list.tools.map(({ name }) => name), ['read_skill', 'show_status', 'express', 'rename_chat', 'message_agent'])
  assert.deepEqual([seen.page.status, seen.wrong.status, seen.get], [403, 404, 405])
  assert.match(seen.stream, /^:\n\n[\s\S]*event: message\ndata: .*slow/)
  const first = seen.url
  await run('Again')
  assert.equal(seen.url, first, 'a program with a session remembers the address')
})

test('stopping a reply also stops the agent it was waiting for', async (t) => {
  const stop = new AbortController()
  let ended = false
  const { run } = stage(t, async (request, signal) => {
    if (who(request) === 'meldbot') return use(request.tools, 'message_agent', { agent: 'meldbot', message: 'x' }).catch(() => 'cut')
    setTimeout(() => stop.abort())
    await new Promise((resolve) => signal.addEventListener('abort', resolve))
    ended = true
    return ''
  })
  await run('Go', 'meldbot', stop.signal)
  await pause()
  assert.ok(ended)
})

/** A shared server with one agent that answers with a number. */
function serve(t, act, tools) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-hub-'))
  let ids = 0
  const asked = []
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async (request) => {
      asked.push(request.messages.map(({ text }) => text))
      return (async function* () {
        yield act ? await act(request) : `R${asked.length}`
      })()
    },
  }
  const chat = createChat({ providers: [provider], settings: memory(), tools })
  const hub = createHub({ chat, store: openStore(folder), asks: createAsks(), newId: () => `s${++ids}` })
  t.after(() => {
    hub.close()
    rmSync(folder, { recursive: true, force: true })
  })
  const settled = async () => {
    do await pause()
    while (hub.working)
  }
  const texts = (id) => hub.snapshot().chats.find((one) => one.id === id)?.messages.map(({ text }) => text)
  return { hub, asked, settled, texts }
}

test('the last question can be asked again with a new text, and an earlier one goes on in a copy', async (t) => {
  const { hub, asked, settled, texts } = serve(t)
  for (const [id, text] of [['q1', 'One'], ['q2', 'Two']]) {
    hub.send({ chat: 'c', message: { id, text } })
    await settled()
  }
  hub.edit({ chat: 'c', message: 'q2', next: { id: 'q3', text: 'Three' } })
  hub.edit({ chat: 'c', message: 'q2', next: { id: 'q3', text: 'Three' } })
  await settled()
  assert.deepEqual(texts('c'), ['One', 'R1', 'Three', 'R3'])
  assert.deepEqual(asked.at(-1), ['One', 'R1', 'Three'])

  assert.throws(() => hub.edit({ chat: 'c', message: 'q1', next: { id: 'q4', text: 'x' } }), { code: 'conflict' })
  assert.throws(() => hub.edit({ chat: 'c', message: 'q3', next: { id: 'q4', text: ' ' } }), { code: 'invalid' })
  hub.edit({ chat: 'c', message: 'q1', next: { id: 'q4', text: 'First' }, copy: 'd' })
  await settled()
  assert.deepEqual([texts('c').length, texts('d')], [4, ['First', 'R4']])
  assert.deepEqual(hub.snapshot().chats.map(({ title }) => title), ['One', 'First'])
})

test('a copy of the chat ends with the chosen reply', async (t) => {
  const { hub, settled, texts } = serve(t)
  for (const id of ['q1', 'q2']) {
    hub.send({ chat: 'c', agent: 'meldbot', message: { id, text: id } })
    await settled()
  }
  const reply = hub.snapshot().chats[0].messages[1].id
  hub.branch({ chat: 'c', after: reply, copy: 'd' })
  hub.branch({ chat: 'c', after: reply, copy: 'd' })
  assert.deepEqual([texts('d'), texts('c').length], [['q1', 'R1'], 4])
  assert.equal(hub.snapshot().chats.find(({ id }) => id === 'd').agent, 'meldbot')
  assert.throws(() => hub.branch({ chat: 'c', after: 'q1', copy: 'e' }), { code: 'conflict' })
})

test('devices see what an agent is doing, and a late report does not bring a finished reply back', async (t) => {
  let report
  let finish
  const { hub, settled } = serve(t, ({ onAction }) => {
    report = onAction
    return new Promise((resolve) => (finish = resolve))
  })
  const events = []
  hub.subscribe((event) => event && events.push(event))
  hub.send({ chat: 'c', agent: 'meldbot', message: { id: 'q', text: 'x' } })
  await pause()
  report({ id: '1', kind: 'command', detail: 'ls', state: 'working' })
  await pause(100)
  report({ id: '1', state: 'done' })
  report({ id: '2', kind: 'later', detail: '', state: 'working' })
  await pause(100)
  assert.deepEqual(hub.snapshot().turns.c.actions.map(({ at, ...action }) => (assert.ok(at > 0), action)), [
    { id: '1-1', agent: 'meldbot', kind: 'command', detail: 'ls', state: 'done' },
    { id: '1-2', agent: 'meldbot', kind: 'later', detail: '', state: 'working' },
  ])
  assert.ok(events.some(({ turns }) => turns?.c?.actions?.length === 1))
  finish('ok')
  await settled()
  report({ id: '2', state: 'done' })
  await pause(100)
  assert.deepEqual(hub.snapshot().turns, {})
})

test('an agent shows a feeling and names the chat, but only the one the user talks to and once', async (t) => {
  const { run } = stage(t, async (request) => {
    if (who(request) === 'meldbot') {
      await use(request.tools, 'express', { feeling: 'worried' })
      return use(request.tools, 'rename_chat', { title: 'Mine' })
    }
    const said = [
      await use(request.tools, 'express', { feeling: 'happy' }),
      await use(request.tools, 'express', { feeling: 'hungry' }),
      await use(request.tools, 'rename_chat', { title: 'Planning a weekend trip to Oslo in May' }),
      await use(request.tools, 'rename_chat', { title: '  Trip   to Oslo ' }),
      await use(request.tools, 'rename_chat', { title: 'Again' }),
      await use(request.tools, 'message_agent', { agent: 'meldbot', message: 'Hi' }),
    ]
    return said.map((one) => one.startsWith('ERROR')).join()
  })
  const { feelings, titles, actions, said } = await run('Plan')
  assert.deepEqual(feelings, [['meldbot', 'happy'], ['meldbot', 'worried']])
  assert.deepEqual(titles, ['Trip to Oslo'])
  assert.deepEqual(actions.filter(({ kind }) => kind === 'title').map(({ agent, detail }) => [agent, detail]), [['meldbot', 'Trip to Oslo']])
  // The last one is Luna's own refusal, passed on as her reply.
  assert.equal(said, 'false,true,true,false,true,true')
})

test('the lead can name the chat too, and a title the user gave stays', async (t) => {
  const { run } = stage(t, ({ tools }) => use(tools, 'rename_chat', { title: 'Refused' }))
  const { said, actions } = await run('Hi', 'meldbot')
  assert.match(said, /^ERROR The user named this chat/)
  assert.deepEqual(actions, [])
})

test('a feeling reaches devices even when the reply ends immediately', async (t) => {
  const tools = createTools()
  t.after(() => tools.close())
  const { hub, settled } = serve(t, async (request) => {
    await use(request.tools, 'express', { feeling: 'surprised' })
    return 'Done'
  }, tools)
  const events = []
  hub.subscribe((event) => event && events.push(event))
  hub.send({ chat: 'c', agent: 'meldbot', message: { id: 'q', text: 'Hello' } })
  await settled()
  assert.ok(events.some((event) => event.turns?.c?.feelings?.byte?.kind === 'surprised'))
})

test('devices see feelings and a new title, unless the user has named the chat', async (t) => {
  let own
  let finish
  const tools = createTools()
  t.after(() => tools.close())
  const { hub, settled } = serve(t, (request) => {
    own = request.tools
    return new Promise((resolve) => (finish = resolve))
  }, tools)
  const events = []
  hub.subscribe((event) => event && events.push(event))
  hub.send({ chat: 'c', agent: 'meldbot', message: { id: 'q', text: 'Hello there' } })
  await pause()
  await use(own, 'rename_chat', { title: 'Greetings' })
  await use(own, 'express', { feeling: 'happy' })
  await pause(100)
  const { chats, turns } = hub.snapshot()
  assert.deepEqual([chats[0].title, turns.c.feelings.byte.kind], ['Greetings', 'happy'])
  assert.ok(events.some((event) => event.turns?.c?.feelings?.byte))
  finish('ok')
  await settled()
  hub.rename({ chat: 'c', title: 'My title' })
  hub.send({ chat: 'c', message: { id: 'q2', text: 'More' } })
  await pause()
  assert.match(await use(own, 'rename_chat', { title: 'Other' }), /^ERROR/)
  finish('ok')
  await settled()
  assert.equal(hub.snapshot().chats[0].title, 'My title')
})

test('an agent shows which step it is on, and what it says next replaces it', async (t) => {
  const { run } = stage(t, async (request) => {
    if (who(request) === 'meldbot') return use(request.tools, 'show_status', { status: 'Reading  the draft' })
    await use(request.tools, 'message_agent', { agent: 'meldbot', message: 'Hi' })
    return use(request.tools, 'show_status', { status: ' ' })
  })
  const { statuses, said } = await run('Plan')
  assert.deepEqual(statuses, [['meldbot', ''], ['meldbot', 'Reading the draft']])
  assert.match(said, /^ERROR/)

  const tools = createTools()
  t.after(() => tools.close())
  let own
  let finish
  const { hub, settled } = serve(t, (request) => {
    own = request.tools
    return new Promise((resolve) => (finish = resolve))
  }, tools)
  hub.send({ chat: 'c', agent: 'meldbot', message: { id: 'q', text: 'Hello' } })
  await pause()
  await use(own, 'show_status', { status: 'x'.repeat(200) })
  await pause(100)
  assert.deepEqual(hub.snapshot().turns.c.doing, { meldbot: 'x'.repeat(80) })
  await use(own, 'show_status', { status: 'Counting' })
  await pause(100)
  assert.deepEqual(hub.snapshot().turns.c.doing, { meldbot: 'Counting' })
  finish('Done')
  await settled()
  assert.equal(hub.snapshot().turns.c, undefined)
})

test('a new chat is named after the beginning of the question, in whole words', () => {
  assert.equal(titleOf({ text: ' Trip  to Oslo ' }), 'Trip to Oslo')
  assert.equal(titleOf({ text: 'Search the web: which is taller, the Eiffel Tower or the Chrysler Building?' }), 'Search the web: which is taller, the…')
  assert.equal(titleOf({ text: 'x'.repeat(60) }), `${'x'.repeat(40)}…`)
  assert.equal(titleOf({ text: '', files: [{ name: 'photo.jpg' }] }), 'photo.jpg')
})

test('an agent also names a chat that still has the long title older versions gave', async (t) => {
  const text = 'Write a warm two-sentence thank-you note to my neighbours for watering the plants while we were away.'
  const old = text.slice(0, 80)
  assert.ok(isUnnamed({ title: old, messages: [{ text }] }))
  assert.ok(isUnnamed({ title: titleOf({ text }), messages: [{ text }] }))
  assert.ok(!isUnnamed({ title: 'Thank-you note', messages: [{ text }] }))
  assert.ok(!isUnnamed({ title: 'Empty chat', messages: [] }))

  const { hub, settled } = serve(t, () => 'Sure.\n<chat-title>Thank-you note</chat-title><chat-next></chat-next>')
  for (const [chat, title] of [['old', old], ['own', 'Neighbours']]) {
    hub.create({ chat, agent: 'meldbot', title })
    hub.send({ chat, message: { id: `q-${chat}`, text } })
  }
  await settled()
  const titles = Object.fromEntries(hub.snapshot().chats.map(({ id, title }) => [id, title]))
  assert.deepEqual(titles, { old: 'Thank-you note', own: 'Neighbours' })
})

test('a reply ends with a hidden title and next message', async (t) => {
  let answer
  const { hub, settled } = serve(t, () => answer)
  const say = async (id, text, reply) => {
    answer = reply
    hub.send({ chat: 'c', agent: 'meldbot', message: { id, text } })
    await settled()
    const { title, next, messages } = hub.snapshot().chats[0]
    return [title, next, messages.at(-1).text]
  }
  assert.deepEqual(await say('a', 'Where to go in May?', 'Oslo.\n<chat-title>Trip to Oslo</chat-title><chat-next>Make it cheaper</chat-next>'), ['Trip to Oslo', 'Make it cheaper', 'Oslo.'])
  // Later replies do not keep changing the title, and an old suggestion does not stay.
  assert.deepEqual(await say('b', 'And June?', 'Bergen.\n<chat-title>Trip to Bergen</chat-title><chat-next></chat-next>'), ['Trip to Oslo', undefined, 'Bergen.'])
  assert.deepEqual(await say('c', 'Thanks', 'Any time'), ['Trip to Oslo', undefined, 'Any time'])
})

test('the hidden ending never shows, however the reply is cut into pieces', () => {
  const read = (text, size) => {
    const found = []
    const ending = createEnding((kind, inside) => found.push([kind, inside]))
    let shown = ''
    for (let at = 0; at < text.length; at += size) {
      shown += ending.take(text.slice(at, at + size))
      assert.doesNotMatch(shown, /<chat/)
    }
    return [shown + ending.close(), found]
  }
  for (const size of [1, 2, 7, 500]) {
    assert.deepEqual(read('Use a <b> tag, a < b.\n\n<chat-title>HTML</chat-title>\n<chat-next>Show more</chat-next>\n', size), ['Use a <b> tag, a < b.', [['title', 'HTML'], ['next', 'Show more']]])
    assert.deepEqual(read('Ends with <c', size), ['Ends with <c', []])
    // Cut off by a limit, or far too long.
    assert.deepEqual(read(`Done <chat-title>${'x'.repeat(50)}`, size), ['Done', []])
  }
})
