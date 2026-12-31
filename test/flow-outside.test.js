import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApps } from '../core/apps.js'
import { createLocked } from '../core/locked.js'
import { PATIENCE } from '../core/guard.js'
import { createPdfReader } from '../server/pdf.js'
import { createUnzip } from '../server/zip.js'
import { createAppStore } from '../vault/apps.js'
import { createComposio } from '../vault/composio.js'
import { createVault } from '../vault/vault.js'
import { KEY, startComposio } from './composio.js'
import { isEditor, reply, space, taskOf, until } from './flow-space.js'
import { lock, makePdf } from './pdfs.js'

const PASSWORD = 'Zażółć 90010112345'
const LINK = 'https://files.example.com/statement-1'
const CODE = `from meldbot import *

found = agent("Find", "Find statements by mail", returns={"problem": "", "mails": [{"id": "text"}]})

@step
def new(found):
    if found["problem"]:
        raise RuntimeError(found["problem"])
    return memory.fresh(found["mails"], key="id", limit=5)

read = agent("Open", "Open the statement", each=new, returns={"problem": "", "balance": "text"})

@step
def told(read):
    return "".join(one["balance"] for one in read)

result = end("Result", after=told)
`

function memory() {
  const files = new Map()
  return { files, read: (name) => files.get(name), write: (name, text) => void files.set(name, text) }
}

async function stage(t, answer, options = {}) {
  const composio = await startComposio()
  t.after(composio.close)
  const storage = memory()
  const store = createAppStore({ storage, composio: createComposio({ patience: 400, runPatience: 400 }), regions: [composio.url] })
  await store.key({ key: KEY })
  const { url } = await store.connect({ app: 'gmail' })
  composio.signIn(url.split('/').at(-1))
  await store.show()
  await store.allow({ app: 'gmail', agent: 'meldbot', on: true })
  const vault = createVault({ storage, send: () => assert.fail('a password was sent') })
  vault.save({ kind: 'password', name: 'Broker', about: 'Daily statements', agents: ['meldbot'], value: PASSWORD, rev: 0 })
  const pdf = await lock(makePdf([`Balance: 1234.56\nClient: ${PASSWORD}`]), PASSWORD)
  const brought = []
  const locked = createLocked({ reader: createPdfReader(), unzip: createUnzip({ limit: 1e6 }), load: async (address) => (brought.push(address.href), pdf), shelves: [] })
  const connected = createApps({ apps: store, ask: (...what) => server.asks.ask(...what) })
  const server = space(t)(answer, { contained: true, trusts: true, tokens: vault, locked, connected, ...options })
  return { ...server, composio, vault, storage, brought, apps: store }
}
const start = async ({ hub, flows, ended }, code = CODE, by = 'schedule') => {
  if (!flows.list.some(({ id }) => id === 'w')) hub.addWorkflow({ id: 'w', name: 'Statements' })
  await flows.write({ id: 'w', files: { 'main.py': code } }, 'user')
  return ended(flows.job.run({ id: 'w', input: '', by }))
}

test('a run on a schedule reads an app and opens a locked file without a question, and the password shows up nowhere', async (t) => {
  const got = []
  const server = await stage(t, async (request, use) => {
    if (taskOf(request) === 'Find') {
      got.push(await use('find_app_action', { app: 'gmail', query: 'fetch emails' }), await use('use_app', { app: 'gmail', action: 'GMAIL_FETCH_EMAILS', input: { query: 'statement' } }))
      return '{"problem": "", "mails": [{"id": "m1"}]}'
    }
    got.push(await use('open_locked_file', { password: 'Broker', address: LINK }))
    return JSON.stringify({ problem: '', balance: /Balance: [\d.]+\nClient: \S+/.exec(got.at(-1))[0] })
  })
  const { asks, brought, calls, store, vault, storage } = server
  const run = await start(server)
  assert.deepEqual([run.state, run.result, asks.list], ['done', 'Balance: 1234.56\nClient: •••', []], JSON.stringify(run))
  assert.match(got[1], /From GMAIL_FETCH_EMAILS/)
  assert.deepEqual(brought, [LINK])
  assert.match(calls[0].instructions, /find_app_action and use_app: Gmail \(gmail\)/)
  assert.match(calls[0].instructions, /open_locked_file[^\n]*\n- Broker: Daily statements/)
  assert.deepEqual(vault.show().log.map(({ kind, allowed }) => [kind, allowed]), [['unlock', true]])
  const seen = JSON.stringify([got, calls, run, store.readDoc('runs:w'), store.readDoc('memory-w'), storage.files.get('log')])
  assert.doesNotMatch(seen, /90010112345/)

  const again = await start(server)
  assert.deepEqual([again.state, again.result ?? '', brought.length], ['done', '', 1], 'nothing new costs no second look')
})

test('a change in an app waits for the user also on a schedule, only until a deadline', async (t) => {
  const got = []
  const send = { app: 'gmail', action: 'GMAIL_SEND_EMAIL', input: { recipient_email: 'ann@example.com', subject: 'Hi', body: 'Statement' } }
  const server = await stage(t, async (_request, use) => {
    got.push(await use('use_app', send))
    return 'Tried.'
  })
  const { asks, composio, hub, flows, apps } = server
  const code = 'from meldbot import *\n\nsent = agent("Send", "Send it")\n'
  const before = Date.now()
  const refused = start(server, code)
  await until(() => asks.list.length === 1)
  const [{ id, run, until: end, once, changes }] = asks.list
  assert.deepEqual([once, run, changes.at(-1).value], [true, flows.runs.at(-1).id, 'Statement'])
  assert.ok(end >= before + PATIENCE && end <= Date.now() + PATIENCE)
  hub.approve({ id, answer: false })
  const { steps } = await refused
  assert.match(got[0], /^ERROR .*did not agree/)
  assert.match(steps.sent.log, /app: Gmail \(failed\)/)
  assert.equal(composio.ran().length, 0)

  const agreed = start(server, code)
  await reply(hub, asks, 'once')
  await agreed
  assert.equal(composio.ran().length, 1)
  assert.deepEqual((await apps.show()).log.map(({ kind, outcome }) => [kind, outcome]), [['change', 'done'], ['change', 'refused']])
})

test('an app that cannot be read fails the run, and the next one finds the same items', async (t) => {
  const server = await stage(t, async (request, use) => {
    if (taskOf(request) === 'Open') return '{"problem": "", "balance": "10"}'
    const read = await use('use_app', { app: 'gmail', action: 'GMAIL_FETCH_EMAILS', input: {} })
    return JSON.stringify(read.startsWith('ERROR') ? { problem: read, mails: [] } : { problem: '', mails: [{ id: 'm1' }] })
  })
  const [account] = server.composio.accounts.keys()
  server.composio.signIn(account, 'EXPIRED')
  const failed = await start(server)
  assert.equal(failed.state, 'failed')
  assert.match(failed.steps.new.error, /sign-in to Gmail has expired/)
  assert.match(failed.steps.found.log, /app: Gmail \(failed\)/)
  server.composio.signIn(account)
  const next = await start(server)
  assert.deepEqual([next.state, next.result], ['done', '10'])
})

test('on a computer of the user a step asks about each locked file', async (t) => {
  let got
  const server = await stage(t, async (_request, use) => (got = await use('open_locked_file', { password: 'Broker', address: LINK })), { contained: false })
  const seen = []
  const running = start(server, 'from meldbot import *\n\nopened = agent("Open", "Open it")\n')
  await reply(server.hub, server.asks, false, seen)
  await running
  assert.deepEqual([seen[0].title, seen[0].changes[0].value, Boolean(seen[0].until)], ['Meld Bot wants to open a locked file', 'Broker', true])
  assert.match(got, /did not agree/)
  assert.deepEqual([server.brought, server.vault.show().log], [[], []])
})

test('the editor learns by name what steps can use, gets none of it itself, and tries a step that does', async (t) => {
  let tools
  const got = []
  const server = await stage(t, async (request, use) => {
    if (!isEditor(request)) return use('open_locked_file', { password: 'Broker', address: LINK })
    tools = (await use()).map(({ name }) => name)
    got.push(JSON.parse(await use('read_workflow')).stepsCanUse, await use('write_file', { path: 'main.py', content: 'from meldbot import *\n\nopened = agent("Open", "Open it")\n' }), await use('try_step', { step: 'opened' }), await use('open_locked_file', { password: 'Broker', address: LINK }))
    return 'Built.'
  })
  server.vault.save({ name: 'GitHub', about: 'Issues', hosts: ['api.example.com'], agents: ['meldbot'], reveal: true, value: 'tok_0123456789', rev: 1 })
  server.hub.addWorkflow({ id: 'w', name: 'Statements' })
  await server.say('Build it', { chat: server.flows.get('w').chat })
  assert.deepEqual(got[0], {
    apps: ['Gmail (gmail)'], passwords: [{ name: 'Broker', about: 'Daily statements' }], lockedFiles: 'They open without a question, also on a schedule.',
    tokens: [{ name: 'GitHub', about: 'Issues', hosts: ['api.example.com'] }],
  })
  assert.match(got[2], /Balance: 1234\.56\nClient: •••[\s\S]*open_locked_file: files\.example\.com/)
  assert.match(got[3], /^ERROR .*no such tool/i)
  assert.ok(!tools.some((name) => ['use_app', 'open_locked_file', 'use_token', 'request_token'].includes(name)))
  assert.match(server.calls[0].instructions, /APPS AND LOCKED FILES/)
  assert.doesNotMatch(JSON.stringify([got, server.calls]), /90010112345|tok_0123456789/)
})

test('without a vault the editor hears that there is nothing to use', async (t) => {
  let shown
  const { hub, flows, say } = space(t)(async (_request, use) => (shown = JSON.parse(await use('read_workflow')), 'Ok.'))
  hub.addWorkflow({ id: 'w', name: 'News' })
  await say('Look', { chat: flows.get('w').chat })
  assert.equal(shown.stepsCanUse, 'No connected apps, passwords to files or tokens.')
})
