// What agents can do in the app itself, through the real tool server, hub and database.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { ACCESS, COMMANDS, READS } from '../core/access.js'
import { createAsks } from '../core/asks.js'
import { describeSettings } from '../core/catalog.js'
import { createChat } from '../core/chat.js'
import { CHANGE_APP, COLORS, createControl, reach, SHAPES } from '../core/control.js'
import { createHub } from '../core/hub.js'
import { createApi } from '../server/api.js'
import { createSettings, plainVault } from '../server/settings.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'
import { fromServer, setLanguage } from '../src/i18n/index.ts'
import { server as serverTexts, ui } from '../src/i18n/pl.ts'
import { describeAction } from '../src/lib/activity.ts'
import { agentColors } from '../src/lib/agents.ts'
import { changesOf, writeAsk } from '../src/lib/asks.ts'
import { shapes } from '../src/skin/bloub/values.ts'

const root = path.join(import.meta.dirname, '..')
const read = (file) => readFileSync(path.join(root, file), 'utf8')
const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(ready) {
  for (let left = 600; !ready(); left--) {
    assert.ok(left > 0, `timed out waiting for: ${ready}`)
    await pause()
  }
}

const SECRETS = { apiKey: 'sk-very-secret', baseUrl: 'https://private.example/v1' }

/** A whole server with one account; \`act(use, request)\` is what the agent does in its reply. */
function serve(t, { env, files, tokens } = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-control-'))
  const store = openStore(folder)
  const asks = createAsks()
  const tools = createTools()
  const calls = []
  const seen = []
  let act = async () => 'ok'
  const provider = {
    id: 'a', label: 'Account A',
    fields: [
      { name: 'apiKey', label: 'API key', type: 'secret', required: true },
      { name: 'baseUrl', label: 'Address', type: 'url' },
      { name: 'model', label: 'Model', type: 'select', default: 'small' },
    ],
    describe: async () => ({ plan: 'Pro', fields: { model: { value: 'small', options: [{ value: 'small', name: 'Small' }, { value: 'big', name: 'Big One' }] } } }),
    limits: async () => ({ fiveHour: { used: 40, resetsAt: 1_800_000_000 } }),
    reply: async (request, _config, signal) => {
      calls.push(request)
      const rpc = async (method, params) => {
        const response = await fetch(request.tools.url, {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal,
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        })
        return (await response.json()).result
      }
      const use = async (name, input) => {
        const { content, isError } = await rpc('tools/call', { name, arguments: input })
        return isError ? `ERROR ${content[0].text}` : content[0].text
      }
      use.list = async () => (await rpc('tools/list')).tools.map(({ name }) => name)
      return (async function* () {
        yield await act(use, request)
      })()
    },
  }
  const broken = { id: 'b', label: 'Account B', fields: [{ name: 'model', label: 'Model', type: 'select' }], describe: async () => { throw new Error('gone') }, reply: async () => assert.fail() }
  const providers = [provider, broken]
  const settings = createSettings({ store, providers, vault: plainVault, env })
  settings.save({ ...settings.load(), provider: 'a', values: { ...settings.load().values, a: { ...SECRETS, model: 'small' } } })
  const facts = () => ({ version: '1.2.3', updates: true, code: true, computer: false })
  const control = createControl({ app: () => reach({ chat, hub, facts }), ask: (tool, signal) => asks.ask(chat.hide(tool), signal) })
  const chat = createChat({ providers, settings, tools, control, files, tokens })
  const hub = createHub({ chat, store, asks })
  t.after(() => {
    hub.close()
    tools.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 })
  })
  let messages = 0
  const steps = []
  hub.subscribe((event) => {
    for (const turn of Object.values(event?.turns ?? {})) if (turn?.actions) steps.push(...turn.actions)
    if (event?.asks) seen.push(...event.asks.filter(({ id }) => !seen.some((one) => one.id === id)))
  })
  /** One message to an agent; \`answers\` are the user's answers to the requests, in order. */
  async function talk(todo, { agent = 'byte', chat: id = 'c', answers = [], access } = {}) {
    let result
    act = async (use, request) => {
      if (request.place.agent !== agent) return 'helper'
      result = await todo(use, request)
      await pause(80)
      return 'Done'
    }
    const queue = [...answers]
    const timer = setInterval(() => {
      const [one] = asks.list
      if (one && queue.length > 0) hub.approve({ id: one.id, answer: queue.shift() })
    }, 2)
    hub.send({ chat: id, agent, access, message: { id: `m${++messages}`, text: 'Do it' } })
    await until(() => !hub.titles().some((one) => one.id === id && one.working && !one.removed))
    clearInterval(timer)
    return result
  }
  const change = (input, options) => talk((use) => use('change_app', input), options)
  const look = async (input, options) => {
    const text = await talk((use) => use('read_app', input), options)
    return text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text
  }
  const status = () => chat.status()
  const agent = (name) => Object.entries(status().agents).find(([, { custom }]) => custom?.name === name)
  return { hub, chat, asks, seen, steps, calls, settings, control, folder, talk, change, look, status, agent }
}

// ── The table ──

test('every command of the server says whether agents may use it', () => {
  // Whatever part of the server a command needs, it is there.
  const part = new Proxy(function () {}, { get: (_, name) => (name === Symbol.toPrimitive ? () => '' : part), apply: () => part })
  const { commands } = createApi(new Proxy({}, { get: () => part }))
  assert.ok(commands.length > 15)
  const unknown = commands.filter((name) => name !== 'settings' && !Object.hasOwn(COMMANDS, name))
  assert.deepEqual(unknown, [], 'decide in core/access.js what agents may do with these commands')

  const api = read('server/api.js')
  const [, settings] = /\n {4}settings\(body[^\n]*\n([\s\S]*?)\n {4}\},/.exec(api)
  const parts = [...settings.matchAll(/body\.(\w+)\)/g)].map(([, name]) => `settings ${name}`)
  assert.deepEqual([...new Set(parts)].filter((name) => !Object.hasOwn(COMMANDS, name)), [], 'a new kind of settings is missing in core/access.js')
  const gets = [...api.matchAll(/if \(name === '([\w-]+)'/g)].map(([, name]) => name)
  assert.ok(gets.length > 5)
  assert.deepEqual(gets.filter((name) => !Object.hasOwn(READS, name)), [], 'decide in core/access.js whether agents may read these')
})

test('the tools reach only what the table allows, and every action is in it', () => {
  const nothing = {}
  const { commands, ...rest } = reach({ chat: nothing, hub: nothing })
  for (const name of Object.keys(commands)) assert.match(ACCESS[name].level, /^(free|ask)$/, name)
  assert.deepEqual(Object.keys(rest).sort(), ['chats', 'editable', 'facts', 'kept', 'layout', 'limits', 'models', 'status'])
  const allowed = Object.entries(ACCESS).filter(([, { level }]) => level === 'free' || level === 'ask')
  assert.deepEqual(allowed.map(([name]) => name).sort(), Object.keys(commands).sort())
  const actions = CHANGE_APP.inputSchema.properties.action.enum
  assert.deepEqual([...new Set(allowed.flatMap(([, access]) => access.actions))].sort(), [...actions].sort())
  for (const { why } of Object.values({ ...ACCESS, ...READS })) assert.ok(why)
  for (const kind of [...actions, 'read_app']) {
    assert.notEqual(describeAction({ kind, state: 'working' }, String), 'Working on it', `${kind} has no text in src/lib/activity.ts`)
  }
})

test('the settings an agent can describe are those of the interface', (t) => {
  const { status } = serve(t)
  const all = describeSettings({ status: status(), facts: {}, accounts: {} })
  const texts = { ...ui, ...serverTexts }
  for (const { name, does, where, value } of all) {
    assert.ok(name && does && value, name)
    for (const step of where) assert.ok(Object.hasOwn(texts, step), `the interface has no "${step}"`)
  }
  const pages = [...read('src/components/ServerSettings.tsx').matchAll(/\{ id: '\w+', label: '([^']+)'/g)].map(([, label]) => label)
  assert.ok(pages.length >= 4)
  assert.deepEqual(pages.filter((page) => !all.some(({ where }) => where[0] === 'Server settings' && where[1] === page)), [], 'a page of the settings is missing in core/catalog.js')
  const own = [...read('src/components/UserSettings.tsx').matchAll(/aria-label=\{t\('([^']+)'\)\}|label=\{t\('([^']+)'\)\}/g)].map(([, a, b]) => a ?? b).filter((label) => label !== 'System')
  assert.deepEqual(own.filter((label) => !all.some(({ where }) => where[1] === label)), [])
})

test('agents choose from the same shapes and colors as the user', () => {
  assert.deepEqual([SHAPES, COLORS], [shapes, agentColors])
})

// ── Settings ──

test('an agent sees the settings without keys, addresses and codes', async (t) => {
  const { look } = serve(t)
  const { settings } = await look({ about: 'settings' })
  const text = JSON.stringify(settings)
  for (const secret of [...Object.values(SECRETS), 'private.example', os.hostname()]) assert.ok(!text.includes(secret), secret)
  const value = (name) => settings.find((one) => one.name === name).value
  assert.equal(value('Account: Account A'), 'signed in, plan Pro; API key: set; Address: set; Model: small; used by: meldbot, byte, luna, atlas')
  assert.match(value('Account: Account B'), /^not responding; Model: default; used by: nobody$/)
  assert.equal(value('Access code and devices'), 'access code: set')
  assert.match(value('Version and updates'), /1\.2\.3/)
  assert.match(value('Theme'), /cannot see/)
  assert.deepEqual(await look({ about: 'limits' }), { a: { fiveHours: '40% used, resets 2027-01-15T08:00' }, b: {} })
  assert.deepEqual(await look({ about: 'models' }), { a: [{ model: 'small', name: 'Small' }, { model: 'big', name: 'Big One' }], b: 'not responding' })
})

test('nothing an agent sends to the tools changes a setting, answers a request or speaks as the user', async (t) => {
  const { talk, settings, hub, asks } = serve(t)
  const before = structuredClone({ provider: settings.load().provider, rev: settings.load().rev, values: settings.load().values })
  const answers = await talk(async (use) => {
    const said = []
    for (const action of [...Object.keys(COMMANDS), 'settings', 'configure', 'approve', 'constructor', '__proto__', undefined]) said.push(await use('change_app', { action, provider: 'b', values: { apiKey: 'x' }, id: 'x', answer: 'once', chat: 'c', message: { id: 'x', text: 'x' } }))
    for (const extra of [{ provider: 'b' }, { values: { apiKey: 'x' } }, { rev: 9 }, { theme: 'light' }, { job: { provider: 'b' } }]) said.push(await use('change_app', { action: 'edit_agent', agent: 'byte', ...extra }))
    said.push(await use('change_app', { action: 'edit_agent', agent: 'settings', think: true }), await use('settings', {}), await use('read_app', { about: 'keys' }), await use('read_app', { about: 'agents', agent: 5 }))
    return said
  })
  for (const answer of answers) assert.match(answer, /^ERROR (There is no|`about` is|`agent` must|edit_agent takes)/)
  const { provider, rev, values } = settings.load()
  assert.deepEqual({ provider, rev, values }, before)
  assert.deepEqual([asks.list, hub.titles().length], [[], 1])
})

test('all allowed changes together leave accounts and keys as they were', async (t) => {
  const { talk, settings, seen, hub } = serve(t)
  const { provider, rev, values } = structuredClone(settings.load())
  await talk(async (use) => {
    const id = /id is (\S+)\./.exec(await use('change_app', { action: 'create_agent', name: 'Spark', role: 'Spanish', instructions: 'Teach.' }))[1]
    for (const input of [
      { action: 'edit_agent', agent: id, model: 'Big One' }, { action: 'save_skill', agent: 'all', skill: 'Menu', about: 'Cooking', text: 'Plan.' },
      { action: 'set_instructions', agent: 'all', instructions: 'Be brief.' }, { action: 'remove_agent', agent: id },
    ]) assert.doesNotMatch(await use('change_app', input), /^ERROR/, input.action)
  }, { answers: Array(5).fill('once') })
  assert.equal(seen.length, 5)
  const now = settings.load()
  assert.deepEqual([now.provider, now.rev, now.values], [provider, rev, values])
  assert.equal(hub.titles().length, 1)
})

// ── Permission ──

test('changed instructions show the old and the new text, and wait for a yes', async (t) => {
  const { change, chat, seen, status, steps } = serve(t)
  chat.assign({ luna: { provider: 'a', model: 'small', notes: 'Be formal.' } })
  assert.match(await change({ action: 'set_instructions', agent: 'Luna', instructions: 'Be\u202E informal.\u200B\n\n\n\n\nAlways.' }, { answers: ['once'] }), /^Changed/)
  const [{ id: _, detail, ...ask }] = seen
  assert.deepEqual(ask, {
    title: 'Byte wants to change instructions', once: true, chat: 'c',
    changes: [{ label: 'Agent', value: 'Luna' }, { label: 'Instructions', before: 'Be formal.', after: 'Be informal.\n\nAlways.' }],
  })
  assert.equal(detail, 'Agent: Luna\n\nInstructions\n- Be formal.\n+ Be informal.\n\nAlways.', 'for an app that does not know changes')
  assert.deepEqual([status().agents.luna.notes, status().agents.byte.notes], ['Be informal.\n\nAlways.', ''])
  assert.deepEqual([...new Set(steps.map(({ kind, detail, state }) => `${kind} ${detail} ${state}`))], ['set_instructions Luna done'])
})

test('a yes "until the reply ends" covers one change, and refusals end the asking', async (t) => {
  const { talk, seen, status, steps } = serve(t)
  const set = (use, instructions) => use('change_app', { action: 'set_instructions', agent: 'all', instructions })
  const said = await talk(async (use) => [await set(use, 'One'), await set(use, 'Two'), await set(use, 'Three'), await set(use, 'Four'), await set(use, 'Five')], { answers: ['all', false, false, false] })
  assert.deepEqual(said.map((one) => one.slice(0, 22)), ['Changed. They apply fr', ...Array(3).fill('ERROR The user did not'), 'ERROR The user keeps r'])
  assert.deepEqual([seen.length, status().shared.notes], [4, 'One'])
  assert.ok(steps.some(({ kind, state }) => kind === 'set_instructions' && state === 'failed'))
})

test('the mode of the chat decides which changes in the app ask', async (t) => {
  const { change, seen, agent } = serve(t)
  const made = { action: 'create_agent', name: 'Spark', role: 'Spanish' }
  assert.match(await change({ action: 'new_chat', agent: 'byte', title: 'Trip' }, { chat: 'strict', access: 'ask', answers: [false] }), /ERROR The user did not agree/)
  assert.deepEqual([seen.length, seen[0].title], [1, 'Byte wants to change something in the app'])
  assert.doesNotMatch(await change(made, { chat: 'free', access: 'full' }), /ERROR/)
  assert.equal(seen.length, 1)
  assert.ok(agent('Spark'))
})

test('nothing happens when the reply is stopped before the answer', async (t) => {
  const { talk, asks, hub, status } = serve(t)
  const work = talk((use) => use('change_app', { action: 'set_instructions', agent: 'all', instructions: 'Late' }).catch(() => 'cut'))
  await until(() => asks.list.length === 1)
  hub.stop({ chat: 'c' })
  await work
  await pause(20)
  assert.deepEqual([asks.list, status().shared.notes], [[], ''])
})

test('a change made while the user was deciding is not overwritten', async (t) => {
  const { talk, asks, hub, chat, status } = serve(t)
  const work = talk((use) => use('change_app', { action: 'set_instructions', agent: 'all', instructions: 'Agent' }))
  await until(() => asks.list.length === 1)
  hub.share({ notes: 'User', rev: chat.status().shared.rev })
  hub.approve({ id: asks.list[0].id, answer: 'once' })
  assert.match(await work, /^ERROR Someone changed this/)
  assert.equal(status().shared.notes, 'User')
})

test('only the agent the user talks to has these tools, and only inside a chat', async (t) => {
  const { talk, calls, chat } = serve(t)
  const [own, helper] = await talk(async (use) => {
    const mine = await use.list()
    await use('message_agent', { agent: 'luna', message: 'Hi' })
    return [mine, calls.at(-1)]
  })
  assert.deepEqual(own.slice(-2), ['read_app', 'change_app'])
  assert.equal(helper.place.agent, 'luna')
  assert.doesNotMatch(helper.instructions, /change_app/)
  assert.match(calls[0].instructions, /change_app/)
  for await (const _ of await chat.reply({ messages: [{ role: 'user', text: 'x' }], agent: 'byte' }, new AbortController().signal));
  assert.doesNotMatch(calls.at(-1).instructions, /change_app/)
})

test('a helper that calls the tools anyway gets nothing', async (t) => {
  const tools = createTools()
  t.after(() => tools.close())
  const control = { open: () => ({ tools: [{ name: 'change_app' }], call: () => 'changed' }) }
  const said = {}
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async ({ tools: own, place }) => (async function* () {
      const call = async (name, args) => (await (await fetch(own.url, { method: 'POST', body: JSON.stringify({ id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()).result.content[0].text
      said[place.agent] = await call('change_app', {})
      if (place.agent === 'byte') await call('message_agent', { agent: 'luna', message: 'x' })
      yield 'ok'
    })(),
  }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) }, tools, control })
  for await (const _ of await chat.reply({ chat: 'c', messages: [{ role: 'user', text: 'x' }], agent: 'byte' }, new AbortController().signal));
  assert.deepEqual(said, { byte: 'changed', luna: 'There is no such tool.' })
})

// ── Agents, instructions and skills ──

test('an agent is created like in the interface, changed and removed, and devices hear of it', async (t) => {
  const { talk, change, agent, seen, hub, look } = serve(t)
  let news = 0
  hub.subscribe((event) => event?.status && news++)
  await change({ action: 'create_agent', name: ' Spark ', role: 'Spanish', instructions: 'Teach me.', model: 'big', think: true, color: '#ff8a65', shape: 'cloud' }, { answers: ['once'] })
  const [id, job] = agent('Spark')
  assert.match(id, /^agent-[a-z0-9]{12}$/)
  assert.deepEqual([job.provider, job.model, job.think, job.notes, job.custom], ['a', 'big', true, 'Teach me.', { name: 'Spark', role: 'Spanish', shape: 'cloud', color: '#FF8A65' }])
  assert.deepEqual(seen[0].changes.map(({ label, after }) => [label, after]),
    [['Name', 'Spark'], ['What it helps with', 'Spanish'], ['Instructions', 'Teach me.'], ['Model', 'Account A · big'], ['Always think longer', true]])

  await change({ action: 'edit_agent', agent: 'spark', name: 'Flash', think: false }, { answers: ['once'] })
  assert.deepEqual(seen[1].changes, [{ label: 'Agent', value: 'Spark' }, { label: 'Name', before: 'Spark', after: 'Flash' }, { label: 'Always think longer', before: true, after: false }])
  assert.equal(agent('Flash')[1].notes, 'Teach me.', 'what was not mentioned stays')
  const { agents } = await look({ about: 'agents' })
  assert.deepEqual(agents.find((one) => one.name === 'Flash'), { id, name: 'Flash', role: 'Spanish', builtIn: false, model: 'Account A · big', thinksLonger: false, group: 'none', hasInstructions: true, skills: [], color: '#FF8A65', shape: 'cloud' })
  assert.equal(agents.find((one) => one.you).id, 'byte')

  const gone = await talk(async (use) => [await use('change_app', { action: 'remove_agent', agent: id }), await use('message_agent', { agent: id, message: 'Hi' })], { answers: ['once'] })
  assert.deepEqual(gone, ['Removed.', 'ERROR This agent no longer exists.'])
  assert.match(seen[2].note, /cannot be undone/)
  assert.deepEqual([agent('Flash'), news], [undefined, 3])
})

test('an agent that changes itself finishes its reply, and the new instructions come with the next one', async (t) => {
  const { talk, calls, hub, status } = serve(t)
  await talk(async (use) => {
    await use('change_app', { action: 'set_instructions', agent: 'byte', instructions: 'Rhyme.' })
    return use('change_app', { action: 'edit_agent', agent: 'byte', model: 'big' })
  }, { answers: ['once', 'once'] })
  assert.equal(hub.snapshot().chats[0].messages.at(-1).text, 'Done')
  assert.deepEqual([status().agents.byte.notes, status().agents.byte.model], ['Rhyme.', 'big'])
  await talk(async () => {})
  assert.deepEqual(calls.map(({ instructions }) => instructions.includes('Rhyme.')), [false, true])
  const [first, second] = calls.map(({ instructions }) => instructions.replace(/\nThe user's instructions: Rhyme\./, ''))
  assert.equal(first, second, 'nothing else in the instructions changes by itself')
})

test('an agent with private files is not removed, and the user is not even asked', async (t) => {
  let full = true
  const { change, asks, seen, agent } = serve(t, { files: { state: () => 'off', holds: () => full, forget() {} } })
  await change({ action: 'create_agent', name: 'Spark', role: 'ideas' }, { answers: ['once'] })
  assert.match(await change({ action: 'remove_agent', agent: 'Spark' }), /ERROR Spark still has files\. .*Only the user can do that/)
  assert.deepEqual([seen.length, asks.list.length], [1, 0])
  assert.ok(agent('Spark'))
  full = false
  assert.equal(await change({ action: 'remove_agent', agent: 'Spark' }, { answers: ['once'] }), 'Removed.')
})

test('a token an agent has read does not get into requests, instructions or skills', async (t) => {
  const value = 'tok_made-up-123456'
  const tokens = { held: () => [{ name: 'GitHub', about: '', hosts: ['api.example.com'], reveal: true }], reveal: () => ({ value }) }
  const { talk, seen, status, steps } = serve(t, { tokens })
  await talk(async (use) => {
    const text = await use('reveal_token', { token: 'GitHub' })
    assert.equal(text, value)
    await use('change_app', { action: 'set_instructions', agent: 'all', instructions: `Log in with ${text}` })
  }, { answers: ['once'] })
  assert.equal(status().shared.notes, 'Log in with •••')
  assert.equal(seen[0].changes.at(-1).after, 'Log in with •••')
  assert.ok(!JSON.stringify([seen, steps, status()]).includes(value))
})

test('skills are added, changed, renamed, read and removed', async (t) => {
  const { talk, change, look, status, seen } = serve(t)
  // Sent at once, they are done one after another.
  const both = await talk((use) => Promise.all(['Menu', 'Letter'].map((skill) => use('change_app', { action: 'save_skill', agent: 'all', skill, about: 'When asked', text: `Steps of ${skill}` }))), { answers: ['once', 'once'] })
  assert.deepEqual(both.map((one) => one.slice(0, 6)), ['Added.', 'Added.'])
  await change({ action: 'save_skill', agent: 'all', skill: 'menu', name: 'Weekly menu', text: 'New steps' }, { answers: ['once'] })
  assert.deepEqual(status().shared.skills.map(({ name, about, text }) => [name, about, text]), [['Weekly menu', 'When asked', 'New steps'], ['Letter', 'When asked', 'Steps of Letter']])
  assert.deepEqual(seen.at(-1).changes, [{ label: 'For all agents' }, { label: 'Skill', before: 'Menu', after: 'Weekly menu' }, { label: 'What to do', before: 'Steps of Menu', after: 'New steps' }])
  assert.deepEqual(await look({ about: 'skills' }), [{ name: 'Weekly menu', about: 'When asked' }, { name: 'Letter', about: 'When asked' }])
  assert.equal((await look({ about: 'skills', name: 'letter' })).text, 'Steps of Letter')
  assert.match((await look({ about: 'skills', agent: 'byte', name: 'letter' })).missing, /of this agent/)
  await change({ action: 'save_skill', agent: 'luna', skill: 'Tone', about: 'Letters', text: 'Warm' }, { answers: ['once'] })
  assert.equal(status().agents.luna.skills[0].name, 'Tone')
  await change({ action: 'remove_skill', agent: 'all', skill: 'Letter' }, { answers: ['once'] })
  assert.equal(status().shared.skills.length, 1)
  assert.equal(await look({ about: 'instructions', agent: 'luna' }), 'There are none yet.')
})

test('what cannot be done is said right away, without asking the user', async (t) => {
  const { talk, seen, chat } = serve(t)
  chat.assign({ 'agent-twin01': { provider: 'a', model: '', custom: { name: 'Twin', role: 'x', shape: 'cloud', color: '#ffffff' } }, 'agent-twin02': { provider: 'a', model: '', custom: { name: 'Twin', role: 'x', shape: 'cloud', color: '#ffffff' } } })
  const wrong = [
    [{ action: 'create_agent', name: 'Spark' }, /`role` is missing/],
    [{ action: 'create_agent', name: 'byte', role: 'x' }, /already an agent/],
    [{ action: 'create_agent', name: 'All', role: 'x' }, /already an agent/],
    [{ action: 'create_agent', name: 'x'.repeat(25), role: 'x' }, /at most 24/],
    [{ action: 'create_agent', name: 'Spark', role: 'x'.repeat(41) }, /40 characters/],
    [{ action: 'create_agent', name: 'Spark', role: 'x', color: 'red' }, /colors are/],
    [{ action: 'create_agent', name: 'Spark', role: 'x', shape: 'cat' }, /shapes are/],
    [{ action: 'create_agent', name: 'Spark', role: 'x', model: 'huge' }, /Its models are: small, big/],
    [{ action: 'create_agent', name: 'Spark', role: 'x', account: 'bank' }, /accounts are: a, b/],
    [{ action: 'edit_agent', agent: 'byte', name: 'Bit' }, /comes with the app/],
    [{ action: 'edit_agent', agent: 'byte', think: 'yes' }, /must be a boolean/],
    [{ action: 'edit_agent', agent: 'byte', think: false }, /Nothing would change/],
    [{ action: 'edit_agent', agent: 'twin', think: true }, /more than one agent[\s\S]*agent-twin01, agent-twin02/],
    [{ action: 'remove_agent', agent: 'luna' }, /cannot be removed/],
    [{ action: 'remove_agent', agent: 'nobody' }, /There is no agent/],
    [{ action: 'set_instructions', agent: 'all', instructions: 'x'.repeat(4001) }, /at most 4000/],
    [{ action: 'set_instructions', agent: 'all', instructions: ' ' }, /Nothing would change/],
    [{ action: 'save_skill', agent: 'all', skill: 'Menu' }, /needs `about`/],
    [{ action: 'save_skill', agent: 'all', skill: 'Menu', about: 'x'.repeat(201), text: 'x' }, /Too long/],
    [{ action: 'remove_skill', agent: 'all', skill: 'Menu' }, /no such skill/],
    [{ action: 'new_chat', agent: 'byte', title: ' ' }, /A title needs/],
    [{ action: 'branch_chat', chat: 'this' }, /has 0 finished replies/],
    [{ action: 'stop_reply', chat: 'this' }, /your own reply/],
    [{ action: 'restore_chat', chat: 'Lost' }, /no removed chat/],
    [{ action: 'place_agent', agent: 'byte', group: ' ' }, /needs a name/],
    [{ action: 'place_agent', agent: 'byte', group: 'pinned', before: 'luna' }, /another place/],
    [{ action: 'edit_group', group: 'main', name: 'Mine' }, /default one/],
    [{ action: 'remove_group', group: 'main' }, /default one/],
  ]
  const said = await talk((use) => Promise.all(wrong.map(([input]) => use('change_app', input))))
  wrong.forEach(([input, expected], index) => assert.match(said[index], expected, JSON.stringify(input)))
  assert.deepEqual(seen, [])
})

test('one reply cannot make changes without end', async (t) => {
  const { talk, hub } = serve(t)
  const said = await talk((use) => Promise.all(Array.from({ length: 22 }, (_, index) => use('change_app', { action: 'new_chat', agent: 'luna', title: `Chat ${index}` }))))
  assert.equal(said.filter((one) => one.startsWith('ERROR No more changes')).length, 2)
  assert.equal(hub.titles().length, 21)
})

// ── Chats and the list ──

test('chats are opened, renamed, copied, deleted and restored, and their contents stay private', async (t) => {
  const { talk, change, look, hub, seen } = serve(t)
  await talk(async () => {}, { agent: 'luna', chat: 'secret' })
  hub.rename({ chat: 'secret', title: 'Gift' })
  const { chats } = await look({ about: 'chats', name: 'gif' })
  assert.deepEqual(chats.map(({ changed, ...rest }) => (assert.match(changed, /^\d{4}-/), rest)), [{ id: 'secret', title: 'Gift', agent: 'Luna' }])
  assert.doesNotMatch(JSON.stringify(await look({ about: 'chats' })), /Done/)

  const opened = await change({ action: 'new_chat', agent: 'luna', title: 'Trip' })
  const id = /id is (\S+)\./.exec(opened)[1]
  assert.deepEqual(hub.snapshot().chats.find((one) => one.id === id).messages, [])
  await change({ action: 'set_chat_title', chat: 'trip', title: 'Trip to Oslo' })
  assert.deepEqual(seen, [], 'this can be undone')
  await talk(async () => {}, { agent: 'luna', chat: id })
  assert.deepEqual([hub.titles().find((one) => one.id === id).title, hub.snapshot().chats.find((one) => one.id === id).messages.length], ['Trip to Oslo', 2])

  // The user gave this title.
  await change({ action: 'set_chat_title', chat: 'Gift', title: 'Other' }, { answers: [false] })
  assert.equal(hub.titles().find((one) => one.id === 'secret').title, 'Gift')
  assert.deepEqual(seen[0].changes, [{ label: 'Chat', before: 'Gift', after: 'Other' }])

  const copy = /copy is (\S+),/.exec(await change({ action: 'branch_chat', chat: 'secret' }))[1]
  assert.equal(hub.titles().find((one) => one.id === copy).agent, 'luna')
  await change({ action: 'remove_chat', chat: copy }, { answers: ['once'] })
  assert.deepEqual([hub.titles().find((one) => one.id === copy).removed, seen.at(-1).title], [true, 'Byte wants to delete a chat'])
  assert.equal(await change({ action: 'restore_chat', chat: copy }), 'Restored.')
  assert.equal(hub.titles().find((one) => one.id === copy).removed, false)
})

test('an agent may delete the very chat it is in, once the user agrees', async (t) => {
  const { change, hub } = serve(t)
  await change({ action: 'remove_chat', chat: 'this' }, { answers: ['once'] })
  await pause(100)
  const [{ removed, working }] = hub.titles()
  assert.deepEqual([removed, working], [true, false])
})

test("another chat's reply is stopped only with permission", async (t) => {
  const { control, chat, asks } = serve(t)
  // Two replies at once: a hub where the other chat is still working.
  const stopped = []
  const rows = [{ id: 'x', title: 'Report', agent: 'luna', named: false, updatedAt: 1, removed: false, working: true, replies: [] }, { id: 'y', title: 'Quiet', updatedAt: 1, removed: false, working: false, replies: [] }]
  const own = createControl({ app: () => reach({ chat, hub: { titles: () => rows, stop: (body) => stopped.push(body) } }), ask: asks.ask })
  const { call } = own.open({ chat: 'c', agent: 'byte', onAction() {} })
  const { signal } = new AbortController()
  const work = call('change_app', { action: 'stop_reply', chat: 'Report' }, signal)
  await until(() => asks.list.length === 1)
  assert.deepEqual([asks.list[0].title, stopped], ['Byte wants to stop a reply', []])
  asks.answer(asks.list[0].id, 'once')
  assert.equal(await work, 'Stopped.')
  assert.deepEqual(stopped, [{ chat: 'x' }])
  await assert.rejects(call('change_app', { action: 'stop_reply', chat: 'Quiet' }, signal), /Nobody is replying/)
  assert.ok(control)
})

test('where the server does not let anyone change agents, agents do not either', async (t) => {
  const { chat, hub, asks } = serve(t)
  const fixed = createControl({ app: () => reach({ chat: { ...chat, editable: false }, hub }), ask: asks.ask })
  const { call } = fixed.open({ chat: 'c', agent: 'byte', onAction() {} })
  await assert.rejects(call('change_app', { action: 'set_instructions', agent: 'all', instructions: 'x' }, new AbortController().signal), /cannot be changed from the app/)
  await assert.rejects(call('change_app', { action: 'new_chat', agent: 'luna', title: 'x' }, AbortSignal.abort()), /reply has ended/)
})

test('the list of agents is arranged for all devices, without asking', async (t) => {
  const { change, look, hub, seen } = serve(t)
  const layout = () => hub.snapshot().layout.data
  await change({ action: 'place_agent', agent: 'luna', group: 'Home' })
  await change({ action: 'place_agent', agent: 'atlas', group: 'home', before: 'luna' })
  const home = () => layout().groups.find(({ name }) => ['Home', 'House'].includes(name))
  assert.deepEqual(home().agents, ['atlas', 'luna'])
  await change({ action: 'place_agent', agent: 'byte', group: 'pinned' })
  assert.deepEqual(layout().pinned, ['meldbot', 'byte'])
  await change({ action: 'edit_group', group: 'Home', name: 'House', folded: true, before: 'main' })
  assert.deepEqual([layout().groups[0].name, home().collapsed], ['House', true])
  const { agents, groups } = await look({ about: 'agents' })
  assert.deepEqual([groups, agents.map(({ group }) => group)], [[{ name: 'House', folded: true }], ['pinned', 'pinned', 'House', 'House']])
  await change({ action: 'place_agent', agent: 'byte', group: 'none' })
  await change({ action: 'remove_group', group: 'House' })
  assert.deepEqual(layout().groups.map(({ id, agents }) => [id, agents]), [['main', ['byte', 'atlas', 'luna']]])
  assert.deepEqual(seen, [])
})

// ── The request on the screen ──

test('a request about a change is written in the language of the device', (t) => {
  t.after(() => setLanguage('en'))
  const ask = {
    id: '1', title: 'Byte wants to change an agent', detail: 'x', note: 'This cannot be undone.',
    changes: [{ label: 'Agent', value: 'Luna' }, { label: 'Always think longer', before: false, after: true }, { label: 'Instructions', before: '', after: 'a\nb' }],
  }
  assert.deepEqual(changesOf(ask).map(({ long }) => long), [false, false, true])
  assert.equal(writeAsk(ask), 'Agent: Luna\n\nAlways think longer\nBefore: Off\nAfter: On\n\nInstructions\nBefore: (empty)\nAfter: a\nb\n\nThis cannot be undone.\n\nAgree only if you asked for this.')
  assert.equal(writeAsk({ id: '1', title: 'x', detail: 'rm -rf' }), 'rm -rf')

  setLanguage('pl')
  const control = read('core/control.js')
  const titles = [...control.matchAll(/'(wants to [^']+)'/g)].map(([, title]) => `Byte ${title}`)
  const labels = [...control.matchAll(/(?:label: |diff\()'([^']+)'/g)].map(([, label]) => label)
  const notes = [...control.matchAll(/note: '([^']+)'/g)].map(([, note]) => note)
  assert.ok(titles.length >= 10 && labels.length > 10 && notes.length === 3)
  for (const title of titles) assert.notEqual(fromServer(title), title)
  for (const label of [...labels, ...notes]) assert.ok(Object.hasOwn({ ...ui, ...serverTexts }, label), label)
})
