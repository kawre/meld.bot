// Logic behind the screens that the computer and the phone share.
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { setLanguage } from '../src/i18n/index.ts'
import { syncAgents, useAgents } from '../src/lib/agents.ts'
import { attend, attended, directionTo, onAttend } from '../src/lib/gaze.ts'
import { elsewhereOf, isEncrypted, maySendSecrets, summaryOf } from '../src/lib/server.ts'
import { callOf, emptySkill, keepSkill, offeredSkills, skillFromFile, startersOf, withStarter } from '../src/lib/skills.ts'
import { describeAppUse, describeTokenUse, mayUse } from '../src/lib/uses.ts'
import { describeUpdate, onServerUpdate, pollUpdate, updateDeadline, useServerUpdate } from '../src/lib/useServerUpdate.ts'
import { invitesUpdate, updateFeedback, useUpdateOffer, watchUpdate } from '../src/lib/useUpdateOffer.ts'
import { sendToken } from '../src/lib/useVault.ts'

afterEach(() => setLanguage('en'))
const menu = { id: 'a', name: 'Weekly menu', about: 'On Sundays', text: 'Plan dinners' }

test('a new avatar syncs independently of former names and resets on a server without appearance settings', (t) => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const writes = []
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem: (key, value) => writes.push([key, value]) } })
  t.after(() => {
    syncAgents({ former: {} })
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else delete globalThis.localStorage
  })
  const read = () => {
    let agents
    function Probe() {
      agents = useAgents()
      return null
    }
    renderToStaticMarkup(createElement(Probe))
    return agents
  }
  const former = { byte: 'Byte' }
  syncAgents({ former })
  const original = read()
  syncAgents({ former, appearance: { shape: 'cloud', color: '#58DFBD', rev: 1 } })
  const changed = read()
  assert.deepEqual([changed.meldbot.shape, changed.meldbot.color], ['cloud', '#58DFBD'])
  assert.deepEqual(changed.byte, original.byte)
  assert.deepEqual(writes, [['meldbot.former', JSON.stringify(former)]])
  syncAgents({ former })
  assert.deepEqual(read(), original)
  localStorage.setItem = () => { throw new Error('Storage blocked') }
  syncAgents({ former: { luna: 'Luna' }, appearance: { shape: 'cloud', color: '#58DFBD', rev: 1 } })
  assert.equal(read().luna.name, 'Luna')
  assert.deepEqual(read().meldbot, changed.meldbot)
})

test('a skill is added, changed in place and refused when something is missing or its name is taken', () => {
  const [, added] = keepSkill([menu], { name: ' Trips ', about: 'Travel', text: 'Ask where' })
  assert.match(added.id, /^skill-\w+$/)
  assert.equal(added.name, 'Trips')
  assert.deepEqual(keepSkill([menu, added], { ...menu, text: 'New' }), [{ ...menu, text: 'New' }, added])
  assert.throws(() => keepSkill([], emptySkill), /needs a name/)
  assert.throws(() => keepSkill([], { ...menu, id: undefined, name: '!!' }), /needs a name/)
  assert.throws(() => keepSkill([menu], { name: 'weekly  MENU', about: 'x', text: 'y' }), /already a skill named "weekly {2}MENU"/)
})

test('a skill comes from a file, unless it is empty, unreadable or too long', async () => {
  const from = (text, size = text.length) => skillFromFile({ name: 'trip_plan.md', size }, async () => text)
  assert.deepEqual(await from('Ask where'), { name: 'Trip plan', about: '', text: 'Ask where' })
  await assert.rejects(from(''), /no instructions/)
  await assert.rejects(from('x'.repeat(20_001)), /no instructions/)
  await assert.rejects(from('Ask', 1e9), /no instructions/)
  await assert.rejects(skillFromFile({ name: 'a', size: 1 }, () => Promise.reject(new Error('gone'))), /no instructions/)
})

test('skills are offered while their name is being written after a slash', () => {
  const skills = [menu, { ...menu, id: 'b', name: 'Trips' }]
  assert.deepEqual(offeredSkills(skills, '/'), skills)
  assert.deepEqual(offeredSkills(skills, '/MEN'), [menu])
  assert.deepEqual(offeredSkills(skills, callOf(menu)), [])
  assert.deepEqual(offeredSkills(skills, 'menu'), [])
})

test('a chat starts from a few prompts and the skills, and another starter keeps what was added', () => {
  const prompts = [['A', 'a: '], ['B', 'b: '], ['C', 'c: ']]
  assert.deepEqual(startersOf(prompts, [menu]).at(-1), ['Weekly menu', '/weekly-menu '])
  assert.equal(startersOf(prompts, [menu, menu, menu]).length, 5)
  assert.equal(startersOf(prompts).length, 3)
  assert.equal(withStarter('a: my cat', 'a: ', 'b: '), 'b: my cat')
  assert.equal(withStarter('my cat', '', 'b: '), 'b: my cat')
})

test('secrets are typed only where nobody on the way can read them', () => {
  assert.equal(isEncrypted('https://meldbot.example'), true)
  assert.equal(isEncrypted('http://box.tail.ts.net:5190'), true)
  assert.equal(isEncrypted('http://192.168.1.2:5190'), false)
  assert.equal(maySendSecrets({ safe: true }, 'here', 'http://192.168.1.2'), true)
  assert.equal(maySendSecrets({ safe: false }, 'here', 'https://meldbot.example'), false)
  assert.equal(maySendSecrets({ safe: false }, 'apart', 'https://meldbot.example'), true)
  assert.equal(maySendSecrets({ safe: false }, 'apart', 'http://192.168.1.2'), false)
})

test('the pointer to another chat prefers one waiting to be read', () => {
  const chats = [{ id: 'a' }, { id: 'b', unread: true }, { id: 'c' }]
  assert.equal(elsewhereOf(chats, ['c'], 'a').id, 'b')
  assert.equal(elsewhereOf(chats, ['c'], 'b').id, 'c')
  assert.equal(elsewhereOf(chats, ['a'], 'b')?.id, 'a')
  assert.equal(elsewhereOf([chats[1]], [], 'b'), undefined)
})

test('a server with settings of its own says what is missing or which model it uses', () => {
  const field = (name, more) => ({ name, label: name, type: 'text', filled: false, value: '', ...more })
  const provider = { label: 'Key', fields: [field('key', { required: true, env: 'KEY' }), field('model', { value: 'small' })] }
  assert.match(summaryOf(false, provider), /^Add KEY to/)
  assert.match(summaryOf(true, provider), /^Connected: small\./)
  assert.match(summaryOf(true, { ...provider, fields: [] }), /^Connected: Key\./)
})

test('the agent looks towards the cursor, never further than to the side', () => {
  const screen = { width: 300, height: 800 }
  assert.deepEqual(directionTo({ x: 150, y: 200 }, { x: 200, y: 300 }, screen), { x: 0.5, y: 0.5 })
  assert.deepEqual(directionTo({ x: 150, y: 200 }, { x: -900, y: 900 }, screen), { x: -1, y: 1 })
  let calls = 0
  const stop = onAttend(() => calls++)
  attend({ x: 1, y: 2 })
  assert.deepEqual(attended(), { x: 1, y: 2 })
  attend(null)
  attend(null)
  stop()
  attend({ x: 1, y: 2 })
  assert.equal(calls, 2)
  attend(null)
})

test('an update says how it goes, and an old failure is forgotten on the newest release', () => {
  const of = (state, latest = '1.3.0', version) => describeUpdate({ state, current: '1.2.0', latest, version })
  assert.deepEqual(of('updating', '1.3.0', '1.3.0'), { versions: 'Version 1.2.0, newest release 1.3.0', progress: 'Installing version 1.3.0. Meldbot will restart when Meld Bot finishes writing.', busy: true, offered: true })
  assert.equal(of('idle').offered, true)
  assert.equal(of('idle').progress, undefined)
  assert.match(of('failed').progress, /1\.3\.0 did not start/)
  assert.deepEqual([of('failed', '1.2.0').progress, of('failed', '1.2.0').offered], [undefined, false])
  assert.match(of('idle', null).versions, /Could not check/)
})

test('a check by hand asks the server at once and tells everyone, and a failed one can be repeated', async (t) => {
  const answers = [{ state: 'idle', current: '1.2.0', latest: '1.3.0' }, null, { state: 'idle', current: '1.2.0', latest: '1.4.0' }]
  const asked = []
  t.mock.method(globalThis, 'fetch', async (url, { method }) => {
    asked.push(`${method} ${url}`)
    const answer = answers.shift()
    if (!answer) throw new TypeError('gone')
    return Response.json(answer)
  })
  const told = []
  t.after(onServerUpdate(({ latest }) => told.push(latest)))
  const seen = []
  let first
  let check
  function Probe() {
    const server = useServerUpdate()
    seen.push(server.checking)
    check = server.check
    first ??= check()
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  assert.deepEqual(seen, [false, true])
  await first
  assert.deepEqual(told, ['1.3.0'])
  await check()
  assert.deepEqual(told, ['1.3.0'])
  await check()
  assert.deepEqual(told, ['1.3.0', '1.4.0'])
  assert.deepEqual(asked, Array(3).fill('GET /api/update'))
})

test('the server button points at an update only when one can be started', () => {
  const of = (state, latest = '1.3.0') => invitesUpdate({ state, current: '1.2.0', latest })
  assert.deepEqual(['idle', 'later', 'failed', 'error'].map((state) => of(state)), [true, true, true, true])
  assert.deepEqual(['checking', 'updating'].map((state) => of(state)), [false, false])
  assert.deepEqual([of('done', '1.2.0'), of('idle', null), invitesUpdate(null)], [false, false, false])
})

test('the server is asked about an update rarely, and not while nobody can see the window', async (test) => {
  test.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  globalThis.document = page
  test.after(() => delete globalThis.document)
  const show = (state) => {
    page.visibilityState = state
    page.dispatchEvent(new Event('visibilitychange'))
  }
  const hour = 60 * 60_000
  let asked = 0
  let answer = async () => ({ state: 'idle', current: '1.2.0', latest: '1.3.0' })
  const told = []
  const pass = async (time) => {
    test.mock.timers.tick(time)
    for (let turn = 0; turn < 5; turn++) await Promise.resolve()
  }
  const stop = watchUpdate(({ state }) => told.push(state), () => (asked++, answer()))
  await pass(0)
  show('hidden')
  show('visible')
  await pass(3 * hour)
  assert.deepEqual([asked, told], [1, ['idle']])

  answer = async () => { throw new Error('gone') }
  await pass(hour)
  await pass(3 * hour)
  assert.equal(asked, 2)

  answer = async () => ({ state: 'updating', current: '1.2.0', latest: '1.3.0' })
  show('hidden')
  await pass(24 * hour)
  assert.equal(asked, 2)
  show('visible')
  await pass(0)
  assert.deepEqual([asked, told.at(-1)], [3, 'updating'])
  await pass(9 * 60_000)
  assert.equal(asked, 3)
  await pass(60_000)
  assert.equal(asked, 4)

  stop()
  await pass(24 * hour)
  assert.equal(asked, 4)
})

test('what agents did with tokens and apps reads as one line, in the language of the device', () => {
  const nameOf = (id) => id.toUpperCase()
  const use = describeTokenUse({ at: 0, agent: 'byte', asker: 'luna', token: 'GitHub', kind: 'request', host: 'api.github.com', allowed: false }, nameOf)
  assert.equal(use.title, 'BYTE · GitHub')
  assert.equal(use.end, 'refused')
  assert.match(use.note, /^api\.github\.com · asked by LUNA · /)
  assert.equal(describeTokenUse({ at: 0, agent: 'byte', token: 'x', kind: 'reveal', allowed: true }, nameOf).end, undefined)
  const app = { at: 0, agent: 'byte', app: 'Gmail', action: 'SEND', kind: 'change', outcome: 'done' }
  assert.match(describeAppUse(app, nameOf).note, /^Send · a change · /)
  assert.equal(describeAppUse(app, nameOf).end, undefined)
  setLanguage('pl')
  assert.notEqual(describeAppUse({ ...app, kind: 'read', outcome: 'running' }, nameOf).end, 'not known whether it worked')
  setLanguage('en')
  assert.equal(describeTokenUse({ at: 0, agent: 'meldbot', token: 'x', kind: 'reveal', allowed: true }, nameOf).title, 'x', 'only a former agent is named')
  assert.deepEqual([mayUse(['meldbot']), mayUse(['byte'])], ['', 'Meld Bot may not use it'])
})

test('a token goes to the open server with its addresses apart', async () => {
  const sent = []
  const to = { origin: 'https://one.example', password: 'code', fetch: async (url, init) => (sent.push([url, JSON.parse(init.body)]), Response.json({ state: 'on' })) }
  const draft = { name: 'GitHub', about: '', header: 'H', reveal: false, hosts: 'a.com, b.com\nc.com', agents: ['meldbot'], value: ' secret ' }
  await sendToken(draft, 3, to)
  await sendToken({ ...draft, id: 'x', value: ' ' }, 4, to)
  assert.equal(sent[0][0], 'https://one.example/api/token-save')
  assert.deepEqual(sent[0][1], { name: 'GitHub', about: '', header: 'H', reveal: false, rev: 3, hosts: ['a.com', 'b.com', 'c.com'], agents: ['meldbot'], value: 'secret' })
  assert.equal('value' in sent[1][1], false)
})

test('update feedback distinguishes a restart from lost contact, timeout and rollback', () => {
  const update = { current: '1.2.0', latest: '1.3.0', state: 'updating' }
  const show = (offline, changes) => updateFeedback({ update, busy: true, ...changes }, offline)
  assert.match(show(false, { asking: true }).progress, /Starting/)
  assert.match(show(false).progress, /Installing version 1.3.0/)
  assert.match(show(true).progress, /Restarting/)
  assert.equal(show(true, { busy: false }).progress, undefined)
  for (const offline of [true, false]) {
    const timeout = show(offline, { expired: true })
    assert.equal(timeout.progress, undefined)
    assert.match(timeout.problem, /longer than expected/)
  }
  update.state = 'failed'
  assert.match(show(false, { busy: false }).problem, /previous one is back/)
  update.latest = null
  assert.match(show(false, { busy: false }).problem, /did not work/)
})

test('losing the update response checks progress without submitting twice, and stopping ignores late answers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  const methods = []
  let finish
  t.mock.method(globalThis, 'fetch', async (_url, { method }) => {
    methods.push(method)
    if (methods.length < 3) throw new TypeError('gone')
    if (methods.length === 3) return Response.json({ state: 'updating' })
    return new Promise((resolve) => { finish = resolve })
  })
  const seenProgress = []
  let request
  function Probe() {
    const server = useUpdateOffer(true, false)
    if (!server.update) server.setUpdate({ state: 'idle', current: '1.2.0', latest: '1.3.0' })
    else {
      request ??= server.ask()
      seenProgress.push(server.progress)
    }
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  assert.deepEqual(seenProgress, [undefined, 'Starting the update…'])
  await request
  const seen = []
  const stop = pollUpdate(undefined, ({ state }) => seen.push(state), () => seen.push('missing'), 2000)
  await settle()
  t.mock.timers.tick(2000)
  await settle()
  t.mock.timers.tick(2000)
  await settle()
  t.mock.timers.tick(10000)
  stop()
  finish(Response.json({ state: 'done' }))
  await settle()
  t.mock.timers.tick(10000)
  assert.deepEqual(methods, ['POST', 'GET', 'GET', 'GET'])
  assert.deepEqual(seen, ['missing', 'updating'])
})

test('update progress expires after five minutes unless the update already finished', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let expired = 0
  const stop = updateDeadline(() => expired++)
  stop()
  updateDeadline(() => expired++)
  t.mock.timers.tick(299999)
  assert.equal(expired, 0)
  t.mock.timers.tick(1)
  assert.equal(expired, 1)
})
