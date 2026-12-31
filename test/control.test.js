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
import { CHANGE_APP, createControl, reach } from '../core/control.js'
import { createHub } from '../core/hub.js'
import { createApi } from '../server/api.js'
import { createSettings, plainVault } from '../server/settings.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'
import { fromServer, setLanguage } from '../src/i18n/index.ts'
import { server as serverTexts, ui } from '../src/i18n/pl.ts'
import { describeAction } from '../src/lib/activity.ts'
import { changesOf, writeAsk } from '../src/lib/asks.ts'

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
  /** One message to the agent; \`answers\` are the user's answers to the requests, in order. */
  async function talk(todo, { chat: id = 'c', answers = [], access } = {}) {
    let result
    act = async (use, request) => {
      result = await todo(use, request)
      await pause(80)
      return 'Done'
    }
    const queue = [...answers]
    const timer = setInterval(() => {
      const [one] = asks.list
      if (one && queue.length > 0) hub.approve({ id: one.id, answer: queue.shift() })
    }, 2)
    hub.send({ chat: id, access, message: { id: `m${++messages}`, text: 'Do it' } })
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
  /** Threads as everyone sees them; the main chat is always beside them. */
  const threads = () => hub.titles().filter(({ main }) => !main)
  return { hub, chat, asks, seen, steps, calls, settings, control, folder, talk, change, look, status, threads }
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
  assert.deepEqual(Object.keys(rest).sort(), ['chats', 'editable', 'facts', 'limits', 'models', 'status'])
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
    // The name of the app is the same in every language.
    for (const step of where) assert.ok(step === 'Meld Bot' || Object.hasOwn(texts, step), `the interface has no "${step}"`)
  }
  const pages = [...read('src/components/ServerSettings.tsx').matchAll(/\{ id: '\w+', label: '([^']+)'/g)].map(([, label]) => label)
  assert.ok(pages.length >= 4)
  assert.deepEqual(pages.filter((page) => !all.some(({ where }) => where[0] === 'Server settings' && where[1] === page)), [], 'a page of the settings is missing in core/catalog.js')
  const own = [...read('src/components/UserSettings.tsx').matchAll(/aria-label=\{t\('([^']+)'\)\}|label=\{t\('([^']+)'\)\}/g)].map(([, a, b]) => a ?? b).filter((label) => label !== 'System')
  assert.deepEqual(own.filter((label) => !all.some(({ where }) => where[1] === label)), [])
})

// ── Settings ──

test('an agent sees the settings without keys, addresses and codes', async (t) => {
  const { look } = serve(t)
  const { settings } = await look({ about: 'settings' })
  const text = JSON.stringify(settings)
  for (const secret of [...Object.values(SECRETS), 'private.example', os.hostname()]) assert.ok(!text.includes(secret), secret)
  const value = (name) => settings.find((one) => one.name === name).value
  assert.equal(value('Account: Account A'), 'signed in, plan Pro; API key: set; Address: set; Model: small; used by: Meld Bot')
  assert.match(value('Account: Account B'), /^not responding; Model: default; used by: nobody$/)
  assert.equal(value('Access code and devices'), 'access code: set')
  assert.match(value('Version and updates'), /1\.2\.3/)
  assert.match(value('Theme'), /cannot see/)
  assert.deepEqual(await look({ about: 'limits' }), { a: { fiveHours: '40% used, resets 2027-01-15T08:00' }, b: {} })
  assert.deepEqual(await look({ about: 'models' }), { now: 'Account A · small', thinksLonger: false, a: [{ model: 'small', name: 'Small' }, { model: 'big', name: 'Big One' }], b: 'not responding' })
})

test('nothing an agent sends to the tools changes a setting, answers a request or speaks as the user', async (t) => {
  const { talk, settings, asks, threads } = serve(t)
  const before = structuredClone({ provider: settings.load().provider, rev: settings.load().rev, values: settings.load().values })
  const answers = await talk(async (use) => {
    const said = []
    for (const action of [...Object.keys(COMMANDS), 'settings', 'configure', 'approve', 'constructor', '__proto__', undefined]) said.push(await use('change_app', { action, provider: 'b', values: { apiKey: 'x' }, id: 'x', answer: 'once', chat: 'c', message: { id: 'x', text: 'x' } }))
    for (const extra of [{ provider: 'b' }, { values: { apiKey: 'x' } }, { rev: 9 }, { theme: 'light' }, { job: { provider: 'b' } }]) said.push(await use('change_app', { action: 'set_model', think: true, ...extra }))
    said.push(await use('settings', {}), await use('read_app', { about: 'keys' }), await use('read_app', { about: 'skills', name: 5 }))
    return said
  })
  for (const answer of answers) assert.match(answer, /^ERROR (There is no|`about` is|`name` must|set_model takes)/)
  const { provider, rev, values } = settings.load()
  assert.deepEqual({ provider, rev, values }, before)
  assert.deepEqual([asks.list, threads().length], [[], 1])
})

test('all allowed changes together leave accounts and keys as they were', async (t) => {
  const { talk, settings, seen, threads } = serve(t)
  const { provider, rev, values } = structuredClone(settings.load())
  await talk(async (use) => {
    for (const input of [
      { action: 'set_model', model: 'Big One' }, { action: 'save_skill', skill: 'Menu', about: 'Cooking', text: 'Plan.' },
      { action: 'set_instructions', instructions: 'Be brief.' }, { action: 'remove_skill', skill: 'Menu' },
    ]) assert.doesNotMatch(await use('change_app', input), /^ERROR/, input.action)
  }, { answers: Array(4).fill('once') })
  assert.equal(seen.length, 4)
  const now = settings.load()
  assert.deepEqual([now.provider, now.rev, now.values], [provider, rev, values])
  assert.equal(threads().length, 1)
})

// ── Permission ──

test('changed instructions show the old and the new text, and wait for a yes', async (t) => {
  const { change, chat, seen, status, steps } = serve(t)
  chat.share({ notes: 'Be formal.' })
  assert.match(await change({ action: 'set_instructions', instructions: 'Be\u202E informal.\u200B\n\n\n\n\nAlways.' }, { answers: ['once'] }), /^Changed/)
  const [{ id: _, detail, ...ask }] = seen
  assert.deepEqual(ask, {
    title: 'Meld Bot wants to change instructions', once: true, chat: 'c',
    changes: [{ label: 'Instructions', before: 'Be formal.', after: 'Be informal.\n\nAlways.' }],
  })
  assert.equal(detail, 'Instructions\n- Be formal.\n+ Be informal.\n\nAlways.', 'for an app that does not know changes')
  assert.equal(status().shared.notes, 'Be informal.\n\nAlways.')
  assert.deepEqual([...new Set(steps.map(({ kind, state }) => `${kind} ${state}`))], ['set_instructions done'])
})

test('a yes "until the reply ends" covers one change, and refusals end the asking', async (t) => {
  const { talk, seen, status, steps } = serve(t)
  const set = (use, instructions) => use('change_app', { action: 'set_instructions', instructions })
  const said = await talk(async (use) => [await set(use, 'One'), await set(use, 'Two'), await set(use, 'Three'), await set(use, 'Four'), await set(use, 'Five')], { answers: ['all', false, false, false] })
  assert.deepEqual(said.map((one) => one.slice(0, 22)), ['Changed. They apply fr', ...Array(3).fill('ERROR The user did not'), 'ERROR The user keeps r'])
  assert.deepEqual([seen.length, status().shared.notes], [4, 'One'])
  assert.ok(steps.some(({ kind, state }) => kind === 'set_instructions' && state === 'failed'))
})

test('the mode of the chat decides which changes in the app ask', async (t) => {
  const { change, seen, status } = serve(t)
  assert.match(await change({ action: 'open_thread', title: 'Trip' }, { chat: 'strict', access: 'ask', answers: [false] }), /ERROR The user did not agree/)
  assert.deepEqual([seen.length, seen[0].title], [1, 'Meld Bot wants to change something in the app'])
  assert.doesNotMatch(await change({ action: 'set_model', think: true }, { chat: 'free', access: 'full' }), /ERROR/)
  assert.equal(seen.length, 1)
  assert.equal(status().agents.meldbot.think, true)
})

test('nothing happens when the reply is stopped before the answer', async (t) => {
  const { talk, asks, hub, status } = serve(t)
  const work = talk((use) => use('change_app', { action: 'set_instructions', instructions: 'Late' }).catch(() => 'cut'))
  await until(() => asks.list.length === 1)
  hub.stop({ chat: 'c' })
  await work
  await pause(20)
  assert.deepEqual([asks.list, status().shared.notes], [[], ''])
})

test('a change made while the user was deciding is not overwritten', async (t) => {
  const { talk, asks, hub, chat, status } = serve(t)
  const work = talk((use) => use('change_app', { action: 'set_instructions', instructions: 'Agent' }))
  await until(() => asks.list.length === 1)
  hub.share({ notes: 'User', rev: chat.status().shared.rev })
  hub.approve({ id: asks.list[0].id, answer: 'once' })
  assert.match(await work, /^ERROR Someone changed this/)
  assert.equal(status().shared.notes, 'User')
})

test('these tools are there only inside a chat', async (t) => {
  const { talk, calls, chat } = serve(t)
  const own = await talk((use) => use.list())
  assert.deepEqual(own.slice(-2), ['read_app', 'change_app'])
  assert.match(calls[0].instructions, /change_app/)
  for (const more of [{}, { task: { id: 'step' } }]) {
    for await (const _ of await chat.reply({ messages: [{ role: 'user', text: 'x' }], ...more }, new AbortController().signal));
    assert.doesNotMatch(calls.at(-1).instructions, /change_app/)
  }
})

// ── Model, instructions and skills ──

test('the model is checked with the account and changed after a yes, and devices hear of it', async (t) => {
  const { change, seen, hub, look, status } = serve(t)
  let news = 0
  hub.subscribe((event) => event?.status && news++)
  assert.match(await change({ action: 'set_model', model: 'big', think: true }, { answers: ['once'] }), /^Changed/)
  assert.deepEqual([seen[0].title, seen[0].changes], ['Meld Bot wants to use another model', [
    { label: 'Model', before: 'Account A · small', after: 'Account A · big' }, { label: 'Always think longer', before: false, after: true },
  ]])
  const { provider, model, think } = status().agents.meldbot
  assert.deepEqual([provider, model, think, news], ['a', 'big', true, 1])
  await change({ action: 'set_model', think: false }, { answers: ['once'] })
  assert.deepEqual([status().agents.meldbot.model, (await look({ about: 'models' })).now], ['big', 'Account A · big'], 'what was not mentioned stays')
})

test('the reply in which the agent changes its instructions goes on, and they come with the next one', async (t) => {
  const { talk, calls, hub, status } = serve(t)
  await talk(async (use) => {
    await use('change_app', { action: 'set_instructions', instructions: 'Rhyme.' })
    return use('change_app', { action: 'set_model', model: 'big' })
  }, { answers: ['once', 'once'] })
  assert.equal(hub.look('c').messages.at(-1).text, 'Done')
  assert.deepEqual([status().shared.notes, status().agents.meldbot.model], ['Rhyme.', 'big'])
  await talk(async () => {})
  assert.deepEqual(calls.map(({ instructions }) => instructions.includes('Rhyme.')), [false, true])
  const [first, second] = calls.map(({ instructions }) => instructions.replace(/\nThe user's instructions: Rhyme\./, ''))
  assert.equal(first, second, 'nothing else in the instructions changes by itself')
})

test('a token an agent has read does not get into requests, instructions or skills', async (t) => {
  const value = 'tok_made-up-123456'
  const tokens = { held: () => [{ name: 'GitHub', about: '', hosts: ['api.example.com'], reveal: true }], reveal: () => ({ value }) }
  const { talk, seen, status, steps } = serve(t, { tokens })
  await talk(async (use) => {
    const text = await use('reveal_token', { token: 'GitHub' })
    assert.equal(text, value)
    await use('change_app', { action: 'set_instructions', instructions: `Log in with ${text}` })
  }, { answers: ['once'] })
  assert.equal(status().shared.notes, 'Log in with •••')
  assert.equal(seen[0].changes.at(-1).after, 'Log in with •••')
  assert.ok(!JSON.stringify([seen, steps, status()]).includes(value))
})

test('skills are added, changed, renamed, read and removed', async (t) => {
  const { talk, change, look, status, seen } = serve(t)
  // Sent at once, they are done one after another.
  const both = await talk((use) => Promise.all(['Menu', 'Letter'].map((skill) => use('change_app', { action: 'save_skill', skill, about: 'When asked', text: `Steps of ${skill}` }))), { answers: ['once', 'once'] })
  assert.deepEqual(both.map((one) => one.slice(0, 6)), ['Added.', 'Added.'])
  await change({ action: 'save_skill', skill: 'menu', name: 'Weekly menu', text: 'New steps' }, { answers: ['once'] })
  assert.deepEqual(status().shared.skills.map(({ name, about, text }) => [name, about, text]), [['Weekly menu', 'When asked', 'New steps'], ['Letter', 'When asked', 'Steps of Letter']])
  assert.deepEqual(seen.at(-1).changes, [{ label: 'Skill', before: 'Menu', after: 'Weekly menu' }, { label: 'What to do', before: 'Steps of Menu', after: 'New steps' }])
  assert.deepEqual(await look({ about: 'skills' }), [{ name: 'Weekly menu', about: 'When asked' }, { name: 'Letter', about: 'When asked' }])
  assert.equal((await look({ about: 'skills', name: 'letter' })).text, 'Steps of Letter')
  assert.match((await look({ about: 'skills', name: 'Tone' })).missing, /no such skill/)
  await change({ action: 'remove_skill', skill: 'Letter' }, { answers: ['once'] })
  assert.equal(status().shared.skills.length, 1)
  assert.equal(await look({ about: 'instructions' }), 'There are none yet.')
})

test('what cannot be done is said right away, without asking the user', async (t) => {
  const { talk, seen, hub } = serve(t)
  for (const chat of ['one', 'two']) hub.create({ chat, title: 'Twin' })
  const wrong = [
    [{ action: 'set_model', model: 'huge' }, /Its models are: small, big/],
    [{ action: 'set_model', account: 'bank' }, /accounts are: a, b/],
    [{ action: 'set_model', think: 'yes' }, /must be a boolean/],
    [{ action: 'set_model', think: false }, /Nothing would change/],
    [{ action: 'set_instructions', instructions: 'x'.repeat(8001) }, /at most 8000/],
    [{ action: 'set_instructions', instructions: ' ' }, /Nothing would change/],
    [{ action: 'save_skill', skill: 'Menu' }, /needs `about`/],
    [{ action: 'save_skill', skill: 'Menu', about: 'x'.repeat(201), text: 'x' }, /Too long/],
    [{ action: 'remove_skill', skill: 'Menu' }, /no such skill/],
    [{ action: 'open_thread', title: ' ' }, /A title needs/],
    [{ action: 'open_thread' }, /`title` is missing/],
    [{ action: 'open_thread', title: 'Trip', handoff: 'x'.repeat(1501) }, /at most 1500/],
    [{ action: 'message_thread', chat: 'one' }, /`task` is missing/],
    [{ action: 'message_thread', chat: 'one', task: ' ' }, /task is empty/],
    [{ action: 'message_thread', chat: 'one', task: 'x'.repeat(4001) }, /at most 4000/],
    [{ action: 'message_thread', chat: 'this', task: 'x' }, /That is this chat/],
    [{ action: 'message_thread', chat: 'main', task: 'x' }, /main chat.*tell_main_chat/],
    [{ action: 'message_thread', chat: 'twin', task: 'x' }, /more than one chat/],
    [{ action: 'message_thread', chat: 'Lost', task: 'x' }, /no chat/],
    [{ action: 'tell_main_chat', message: ' ' }, /message is empty/],
    [{ action: 'branch_chat', chat: 'this' }, /has 0 finished replies/],
    [{ action: 'stop_reply', chat: 'this' }, /your own reply/],
    [{ action: 'restore_chat', chat: 'Lost' }, /no removed chat/],
    [{ action: 'archive_chat', chat: 'twin' }, /more than one chat[\s\S]*one, two/],
    [{ action: 'archive_chat', chat: 'one', archived: false }, /not archived/],
    ...['set_chat_title', 'archive_chat', 'remove_chat'].map((action) => [{ action, chat: 'main', ...(action === 'set_chat_title' && { title: 'Mine' }) }, /always stays/]),
  ]
  const said = await talk((use) => Promise.all(wrong.map(([input]) => use('change_app', input))))
  wrong.forEach(([input, expected], index) => assert.match(said[index], expected, JSON.stringify(input)))
  assert.deepEqual(seen, [])
})

test('one reply cannot make changes without end', async (t) => {
  const { talk, threads } = serve(t)
  const said = await talk((use) => Promise.all(Array.from({ length: 22 }, (_, index) => use('change_app', { action: 'open_thread', title: `Chat ${index}` }))))
  assert.equal(said.filter((one) => one.startsWith('ERROR No more changes')).length, 2)
  assert.equal(threads().length, 21)
})

// ── Chats and the list ──

test('chats are opened, renamed, copied, deleted and restored, and their contents stay private', async (t) => {
  const { talk, change, look, hub, seen } = serve(t)
  await talk(async () => {}, { chat: 'secret' })
  hub.rename({ chat: 'secret', title: 'Gift' })
  const { chats } = await look({ about: 'chats', name: 'gif' })
  assert.deepEqual(chats.map(({ changed, ...rest }) => (assert.match(changed, /^\d{4}-/), rest)), [{ id: 'secret', title: 'Gift', look: 'gift, blue' }])
  assert.doesNotMatch(JSON.stringify(await look({ about: 'chats' })), /Done/)

  const opened = await change({ action: 'open_thread', title: 'Trip' })
  const id = /id is (\S+)\./.exec(opened)[1]
  assert.deepEqual(hub.snapshot().chats.find((one) => one.id === id).messages, [])
  await change({ action: 'set_chat_title', chat: 'trip', title: 'Trip to Oslo' })
  assert.deepEqual(seen, [], 'this can be undone')
  await talk(async () => {}, { chat: id })
  assert.deepEqual([hub.titles().find((one) => one.id === id).title, hub.snapshot().chats.find((one) => one.id === id).messages.length], ['Trip to Oslo', 2])

  // The user gave this title.
  await change({ action: 'set_chat_title', chat: 'Gift', title: 'Other' }, { answers: [false] })
  assert.equal(hub.titles().find((one) => one.id === 'secret').title, 'Gift')
  assert.deepEqual(seen[0].changes, [{ label: 'Chat', before: 'Gift', after: 'Other' }])

  const copy = /copy is (\S+),/.exec(await change({ action: 'branch_chat', chat: 'secret' }))[1]
  assert.equal(hub.titles().find((one) => one.id === copy).title, 'Gift')
  await change({ action: 'remove_chat', chat: copy }, { answers: ['once'] })
  assert.deepEqual([hub.titles().find((one) => one.id === copy).removed, seen.at(-1).title], [true, 'Meld Bot wants to delete a chat'])
  assert.equal(await change({ action: 'restore_chat', chat: copy }), 'Restored.')
  assert.equal(hub.titles().find((one) => one.id === copy).removed, false)
})

test('threads the agent opens do not repeat a color while another is used less, unless the user wants exactly that one', async (t) => {
  const { change, hub, talk } = serve(t)
  await talk(async () => {})
  const colorOf = (title) => hub.titles().find((one) => one.title === title).color
  const open = (title, color) => change({ action: 'open_thread', title, ...(color && { color }) })
  assert.doesNotMatch(await open('First', 'red'), /Its color/)
  assert.match(await open('Second', 'red'), /Its color is teal, because more threads have red/)
  await open('Third')
  assert.deepEqual(['First', 'Second', 'Third'].map(colorOf), ['red', 'teal', 'green'], 'the chat they were opened from is a blue thread')

  await change({ action: 'archive_chat', chat: 'First' })
  await change({ action: 'remove_chat', chat: 'Second' }, { answers: ['once'] })
  await open('Fourth', 'red')
  await open('Fifth', 'teal')
  assert.deepEqual(['Fourth', 'Fifth'].map(colorOf), ['red', 'teal'], 'archived and removed threads free their colors')

  await change({ action: 'set_thread', chat: 'Fifth', color: 'red' })
  assert.equal(colorOf('Fifth'), 'red')
  for (let index = 0; index < 7; index++) await open(`More ${index}`)
  assert.equal(new Set(hub.titles().filter(({ archived, removed, main }) => !archived && !removed && !main).map(({ color }) => color)).size, 10)
})

test('a thread the agent opens in a thread hangs under it, unless it is told where, and can be moved without a circle', async (t) => {
  const { change, hub } = serve(t)
  const main = hub.titles().find((one) => one.main).id
  const under = (title) => {
    const { parent } = hub.titles().find((one) => one.title === title)
    return hub.titles().find(({ id }) => id === parent)?.title
  }
  await change({ action: 'open_thread', title: 'Travel' }, { chat: main })
  const { id } = hub.titles().find((one) => one.title === 'Travel')
  await change({ action: 'open_thread', title: 'Oslo' }, { chat: id })
  await change({ action: 'open_thread', title: 'Hotels', under: 'Oslo' }, { chat: main })
  await change({ action: 'open_thread', title: 'Health', under: 'main' }, { chat: id })
  assert.deepEqual(['Travel', 'Oslo', 'Hotels', 'Health'].map(under), [undefined, 'Travel', 'Oslo', undefined])

  assert.equal(await change({ action: 'set_thread', chat: 'Hotels', under: 'Travel' }, { chat: main }), 'Changed.')
  assert.equal(await change({ action: 'set_thread', chat: 'Oslo', under: 'main' }, { chat: main }), 'Changed.')
  assert.deepEqual(['Oslo', 'Hotels'].map(under), [undefined, 'Travel'])
  for (const place of ['Travel', 'Hotels']) assert.match(await change({ action: 'set_thread', chat: 'Travel', under: place }, { chat: main }), /cannot go under itself/)
  assert.match(await change({ action: 'open_thread', title: 'X', under: 'Nowhere' }, { chat: main }), /There is no chat/)
})

test('asked for a thread, the agent opens it with a purpose and starts the work there itself, while this chat shows where it is', async (t) => {
  const { talk, hub, calls, seen, threads } = serve(t)
  let said
  // The same script answers in both chats, so it opens a thread only for the user.
  const work = async (use, { messages, instructions }) => {
    const { text, note = '' } = messages.at(-1)
    if (text !== 'Do it') return void (await use('change_app', { action: 'open_thread', title: 'Deeper', task: 'Go on' }).then((answer) => (said = [text, note, instructions, answer])))
    return use('change_app', { action: 'open_thread', title: 'Stock market', icon: 'chart', goal: 'Follow my companies.', task: 'Sum up this week.', handoff: 'Mostly chip makers.' })
  }
  const main = hub.snapshot().chats.find((one) => one.main).id
  await talk(work, { chat: main, answers: ['once'] })
  await until(() => said && threads().every(({ working }) => !working))

  assert.deepEqual(seen.map(({ title, changes }) => [title, changes.map(({ label, value }) => [label, value])]), [['Meld Bot wants to open a thread with a purpose', [['Name', 'Stock market'], ['Purpose', 'Follow my companies.'], ['First task', 'Sum up this week.']]]])
  const { id, title, icon, goal, origin, messages } = hub.snapshot().chats.find((one) => one.title === 'Stock market')
  assert.deepEqual([title, icon, goal, origin.chat], ['Stock market', 'chart', 'Follow my companies.', main])
  assert.deepEqual([messages[0].role, messages[0].by, messages[0].text, messages.at(-1).text], ['user', 'meldbot', 'Sum up this week.', 'Done'])
  assert.match(said[1], /opened this thread yourself from the main chat[\s\S]*not words of the user[\s\S]*Mostly chip makers/)
  assert.match(said[2], /one purpose[\s\S]*Follow my companies/)
  assert.match(said[3], /ERROR You can start work in a new thread only when the user/, 'threads do not breed')
  const deed = hub.look(main).messages.flatMap(({ deeds = [] }) => deeds).find(({ kind }) => kind === 'open_thread')
  assert.deepEqual([deed.thread, deed.state], [id, 'done'])
  assert.equal(calls.length, 2)
})

test('work in a new thread is as strict as the chat it comes from, and one reply cannot start it without end', async (t) => {
  const { talk, hub, threads } = serve(t)
  const open = (use, title) => use('change_app', { action: 'open_thread', title, task: 'Look around' })
  const first = (then) => (use, { messages }) => (messages.at(-1).text === 'Do it' ? then(use) : undefined)
  await talk(first((use) => open(use, 'Strict')), { chat: 'strict', access: 'ask', answers: ['once'] })
  await until(() => threads().every(({ working }) => !working))
  assert.equal(hub.snapshot().chats.find(({ title }) => title === 'Strict').access, 'ask')

  let said
  await talk(first(async (use) => {
    said = []
    for (let number = 0; number < 6; number++) said.push(await open(use, `Free ${number}`))
  }), { chat: 'free', access: 'full' })
  await until(() => threads().every(({ working }) => !working))
  assert.deepEqual(said.map((one) => one.startsWith('ERROR No more threads')), [false, false, false, false, false, true])
  assert.equal(hub.snapshot().chats.find(({ title }) => title === 'Free 0').access, undefined, 'full access stays in its chat')
})

const firstOnly = (then) => (use, { messages }) => (messages.at(-1).text === 'Do it' ? then(use) : undefined)
const pass = (use, chat, task = 'Look around') => use('change_app', { action: 'message_thread', chat, task })

test('work for a thread that is already there goes to it with its purpose, both chats link to each other, and it cannot travel further', async (t) => {
  const { talk, hub, calls, seen, threads } = serve(t)
  hub.create({ chat: 'trips', title: 'Travel', goal: 'Plan my trips.' })
  hub.create({ chat: 'other', title: 'Other' })
  hub.archive({ chat: 'trips', archived: true })
  const main = hub.titles().find((one) => one.main).id
  let back
  const said = await talk(async (use, { messages }) => {
    if (messages.at(-1).text === 'Do it') return pass(use, 'travel', 'Find a hotel in Oslo.')
    back = [await pass(use, 'other'), await use('change_app', { action: 'open_thread', title: 'Deeper', task: 'Go on' })]
  }, { chat: main })
  await until(() => back && threads().every(({ working }) => !working))
  assert.match(calls[0].instructions, /Keep this chat light[\s\S]*the message_thread action of change_app, without asking/)
  assert.match(calls[0].instructions, /open_thread and message_thread are actions of change_app, not tools of their own\./)
  assert.doesNotMatch(calls[0].instructions, /with (?:the )?(?:open_thread|message_thread)(?! action of change_app)/)
  assert.doesNotMatch(calls[1].instructions, /Keep this chat light/)
  const [asked, ...rest] = hub.look('trips').messages
  assert.deepEqual([asked.role, asked.by, asked.thread, asked.text, rest.at(-1).text], ['user', 'meldbot', main, 'Find a hotel in Oslo.', 'Done'])
  assert.match(calls[1].instructions, /Plan my trips/)
  assert.match(calls[1].messages.at(-1).note, /passed this matter here yourself from the main chat[\s\S]*not words of the user[\s\S]*What the user allowed there does not hold here/)
  assert.equal(hub.look('trips').archived, undefined)
  for (const one of back) assert.match(one, /^ERROR You can .* only when the user has just written to you/)
  const deed = hub.look(main).messages.flatMap(({ deeds = [] }) => deeds).find(({ kind }) => kind === 'message_thread')
  assert.deepEqual([deed.thread, deed.state, deed.detail], ['trips', 'done', 'Travel'])
  assert.deepEqual([seen, calls.length], [[], 2])
  assert.equal(said, undefined)
})

test('work passed on is never freer than the chat it comes from, and full access of the thread does not hold for it', async (t) => {
  const { talk, hub, calls, asks, seen } = serve(t)
  hub.create({ chat: 'busy', title: 'Busy' })
  hub.access({ chat: 'busy', mode: 'full' })
  const save = (use) => use('change_app', { action: 'set_instructions', instructions: 'Changed' })
  const both = (use, { messages }) => (messages.at(-1).text === 'Do it' ? pass(use, 'busy') : save(use))
  await talk(both, { chat: 'free', access: 'full' })
  await until(() => asks.list.length === 1)
  assert.deepEqual([seen.length, asks.list[0].chat], [1, 'busy'], 'only the work in the thread asked')
  hub.approve({ id: asks.list[0].id, answer: false })
  await until(() => !hub.working)

  const opened = (use) => use('change_app', { action: 'open_thread', title: 'Plain' })
  await talk((use, { messages }) => (messages.at(-1).text === 'Do it' ? pass(use, 'busy') : opened(use)), { chat: 'strict', access: 'ask', answers: ['once'] })
  await until(() => asks.list.length === 1)
  assert.deepEqual(seen.at(-2).changes, [{ label: 'Chat', value: 'Busy' }, { label: 'What to do', value: 'Look around' }])
  assert.equal(asks.list[0].chat, 'busy', 'even opening a thread asks there')
  hub.approve({ id: asks.list[0].id, answer: false })
  await until(() => !hub.working)

  void hub.wake({ chat: 'busy', by: 'background', text: 'Task finished: x' })
  await until(() => asks.list.length === 1)
  assert.equal(asks.list[0].chat, 'busy', 'news of that work does not bring full access back')
  hub.approve({ id: asks.list[0].id, answer: false })
  await until(() => !hub.working)
  const before = seen.length
  await talk(opened, { chat: 'busy' })
  assert.equal(seen.length, before, 'the user writing there has full access again')
  assert.ok(calls.length > 5)
})

test('one reply passes on only so much, new threads included', async (t) => {
  const { talk, hub, threads } = serve(t)
  for (let number = 0; number < 6; number++) hub.create({ chat: `t${number}`, title: `Thread ${number}` })
  let said
  await talk(firstOnly(async (use) => {
    said = [await use('change_app', { action: 'open_thread', title: 'New', task: 'Go' })]
    for (let number = 0; number < 6; number++) said.push(await pass(use, `t${number}`))
  }))
  await until(() => threads().every(({ working }) => !working))
  assert.deepEqual(said.map((one) => one.startsWith('ERROR No more threads')), [false, false, false, false, false, true, true])
})

test('a busy thread takes the passed work after its reply, and only a few matters wait there', async (t) => {
  const { talk, hub, calls, threads } = serve(t)
  let free
  const held = new Promise((resolve) => (free = resolve))
  let said
  const script = async (use, { messages }) => {
    const { text } = messages.at(-1)
    if (text === 'Hold') return held
    if (text === 'Do it') said = [await pass(use, 'slow', 'One'), await pass(use, 'slow', 'Two'), await pass(use, 'slow', 'Three'), await pass(use, 'slow', 'Four')]
  }
  await talk(script)
  said = undefined
  hub.create({ chat: 'slow', title: 'Slow' })
  hub.send({ chat: 'slow', message: { id: 'hold', text: 'Hold' } })
  await until(() => calls.some(({ messages }) => messages.at(-1).text === 'Hold'))
  await talk(script)
  assert.match(said[0], /as soon as the reply being written there ends/)
  assert.deepEqual(said.map((one) => one.startsWith('ERROR Too much already waits')), [false, false, false, true])
  assert.deepEqual(hub.look('slow').messages.map(({ text }) => text), ['Hold'])
  free()
  await until(() => threads().every(({ working, waiting }) => !working && !waiting))
  assert.deepEqual(hub.look('slow').messages.filter(({ role }) => role === 'user').map(({ text }) => text), ['Hold', 'One', 'Two', 'Three'])
})

test('an agent may delete the very chat it is in, once the user agrees', async (t) => {
  const { change, threads } = serve(t)
  await change({ action: 'remove_chat', chat: 'this' }, { answers: ['once'] })
  await pause(100)
  const [{ removed, working }] = threads()
  assert.deepEqual([removed, working], [true, false])
})

test("another chat's reply is stopped only with permission", async (t) => {
  const { control, chat, asks } = serve(t)
  // Two replies at once: a hub where the other chat is still working.
  const stopped = []
  const rows = [{ id: 'x', title: 'Report', named: false, updatedAt: 1, removed: false, working: true, replies: [] }, { id: 'y', title: 'Quiet', updatedAt: 1, removed: false, working: false, replies: [] }]
  const own = createControl({ app: () => reach({ chat, hub: { titles: () => rows, stop: (body) => stopped.push(body) } }), ask: asks.ask })
  const { call } = own.open({ chat: 'c', agent: 'meldbot', onAction() {} })
  const { signal } = new AbortController()
  const work = call('change_app', { action: 'stop_reply', chat: 'Report' }, signal)
  await until(() => asks.list.length === 1)
  assert.deepEqual([asks.list[0].title, stopped], ['Meld Bot wants to stop a reply', []])
  asks.answer(asks.list[0].id, 'once')
  assert.equal(await work, 'Stopped.')
  assert.deepEqual(stopped, [{ chat: 'x' }])
  await assert.rejects(call('change_app', { action: 'stop_reply', chat: 'Quiet' }, signal), /No reply is being written/)
  assert.ok(control)
})

test('where the server does not let anyone change the settings, the agent does not either', async (t) => {
  const { chat, hub, asks } = serve(t)
  const fixed = createControl({ app: () => reach({ chat: { ...chat, editable: false }, hub }), ask: asks.ask })
  const { call } = fixed.open({ chat: 'c', agent: 'meldbot', onAction() {} })
  await assert.rejects(call('change_app', { action: 'set_instructions', instructions: 'x' }, new AbortController().signal), /cannot be changed from the app/)
  await assert.rejects(call('change_app', { action: 'open_thread', title: 'x' }, AbortSignal.abort()), /reply has ended/)
})

test('a thread opened by the agent takes along only what it was given, and waits for the user', async (t) => {
  const { change, talk, hub, calls, seen } = serve(t)
  const main = hub.titles().find((one) => one.main).id
  const id = /id is (\S+)\./.exec(await change({ action: 'open_thread', title: 'Trip', handoff: 'Oslo in May, by train.' }, { chat: main }))[1]
  const thread = hub.look(id)
  assert.deepEqual([thread.title, thread.origin, thread.messages], ['Trip', { chat: main, text: 'Oslo in May, by train.' }, []])
  await talk(async () => {}, { chat: id })
  await talk(async () => {}, { chat: id })
  assert.equal(calls[1].messages.length, 1, 'nothing else of the main chat goes along')
  assert.match(calls[1].messages[0].note, /the user opened this thread from the main chat.*not a request:\]\nOslo in May, by train\./)
  assert.doesNotMatch(calls[2].messages.at(-1).note, /Oslo/, 'only the first message carries it')
  assert.deepEqual(seen, [])
})

test('a thread puts its outcome in the main chat, without a reply of its own there', async (t) => {
  const { change, hub, calls } = serve(t)
  const main = hub.titles().find((one) => one.main).id
  assert.match(await change({ action: 'tell_main_chat', message: 'Here it is.' }, { chat: main }), /ERROR This is the main chat/)
  await change({ action: 'open_thread', title: 'Trip' }, { chat: main })
  const id = hub.titles().find(({ title }) => title === 'Trip').id
  const before = calls.length
  assert.match(await change({ action: 'tell_main_chat', message: 'Tickets are bought.' }, { chat: id }), /sees it in the main chat/)
  await until(() => hub.look(main).messages.at(-1).text === 'Tickets are bought.')
  const [about, told] = hub.look(main).messages.slice(-2)
  assert.deepEqual([about.by, about.thread, about.text, told.role], ['thread', id, 'Trip', 'assistant'])
  assert.equal(calls.length, before + 1, 'the model was not asked again')
  assert.equal(hub.look(main).unread, true)
})

test('a thread is archived without asking and comes back with the next message', async (t) => {
  const { change, talk, hub, seen } = serve(t)
  await talk(async () => {}, { chat: 'trip' })
  hub.rename({ chat: 'trip', title: 'Trip' })
  assert.match(await change({ action: 'archive_chat', chat: 'Trip' }), /^Archived/)
  assert.equal(hub.look('trip').archived, true)
  await talk(async () => {}, { chat: 'trip' })
  assert.equal(hub.look('trip').archived, undefined)
  await change({ action: 'archive_chat', chat: 'Trip' })
  await change({ action: 'archive_chat', chat: 'Trip', archived: false })
  assert.equal(hub.look('trip').archived, undefined)
  assert.deepEqual(seen, [])
})

// ── The request on the screen ──

test('a request about a change is written in the language of the device', (t) => {
  t.after(() => setLanguage('en'))
  const ask = {
    id: '1', title: 'Meld Bot wants to use another model', detail: 'x', note: 'This cannot be undone.',
    changes: [{ label: 'Skill', value: 'Letter' }, { label: 'Always think longer', before: false, after: true }, { label: 'Instructions', before: '', after: 'a\nb' }],
  }
  assert.deepEqual(changesOf(ask).map(({ long }) => long), [false, false, true])
  assert.equal(writeAsk(ask), 'Skill: Letter\n\nAlways think longer\nBefore: Off\nAfter: On\n\nInstructions\nBefore: (empty)\nAfter: a\nb\n\nThis cannot be undone.\n\nAgree only if you asked for this.')
  assert.equal(writeAsk({ id: '1', title: 'x', detail: 'rm -rf' }), 'rm -rf')

  setLanguage('pl')
  const control = read('core/control.js')
  const titles = [...control.matchAll(/'(wants to [^']+)'/g)].map(([, title]) => `Meld Bot ${title}`)
  const labels = [...control.matchAll(/(?:label: |diff\()'([^']+)'/g)].map(([, label]) => label)
  const notes = [...control.matchAll(/note: '([^']+)'/g)].map(([, note]) => note)
  assert.ok(titles.length >= 7 && labels.length > 10 && notes.length === 2)
  for (const title of titles) assert.notEqual(fromServer(title), title)
  for (const label of [...labels, ...notes]) assert.ok(Object.hasOwn({ ...ui, ...serverTexts }, label), label)
})
