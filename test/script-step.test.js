import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { createChat } from '../core/chat.js'
import { sendScript } from '../docker/computer/script.js'
import { applyOps, newWorkflow, problems } from '../core/flow.js'
import { createFlows } from '../core/flows.js'
import { createFlowTools } from '../core/flow-tools.js'
import { createScheduler } from '../core/scheduler.js'
import { createScriptRunner } from '../server/script.js'
import { openStore } from '../server/store.js'
import { fromServer, setLanguage } from '../src/i18n/index.ts'

const folders = []
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })))
const temporary = () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-script-'))
  folders.push(folder)
  return folder
}
const pause = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(check, label = 'condition') {
  for (let i = 0; i < 400; i++) {
    if (check()) return
    await pause(10)
  }
  assert.fail(`Timed out waiting for ${label}`)
}

const nodeCmd = (code) => {
  const encoded = Buffer.from(code, 'utf8').toString('base64')
  const call = process.platform === 'win32' ? '& ' : ''
  return `${call}"${process.execPath}" -e "eval(Buffer.from('${encoded}','base64').toString('utf8'))"`
}

test('flow validation supports script steps without an agent and flags empty commands', () => {
  const empty = newWorkflow({ id: 'w', name: 'News', now: 0 })
  const withScript = applyOps(empty, [
    { op: 'add', step: { id: 'fetch', kind: 'script', title: 'Fetch', text: '', agent: 'byte', x: 280, y: 0 } },
    { op: 'link', link: { from: 'start', to: 'fetch' } },
  ])
  assert.equal(withScript.steps[1].agent, undefined)
  const found = problems(withScript, {})
  assert.deepEqual(found, [{ step: 'fetch', text: 'Write the command to run in this step.' }])
  setLanguage('pl')
  assert.notEqual(fromServer(found[0].text), found[0].text)
  setLanguage('en')

  const ready = applyOps(withScript, [
    { op: 'change', id: 'fetch', change: { text: 'echo ok' } },
    { op: 'add', step: { id: 'done', kind: 'end', title: 'Done', text: '', x: 560, y: 0 } },
    { op: 'link', link: { from: 'fetch', to: 'done' } },
  ])
  assert.deepEqual(problems(ready, {}), [])

  const fromAgent = applyOps(empty, [
    { op: 'add', step: { id: 's', kind: 'agent', title: 'Step', text: 'echo hi', agent: 'byte', x: 280, y: 0 } },
    { op: 'change', id: 's', change: { kind: 'script' } },
  ])
  assert.equal(fromAgent.steps[1].kind, 'script')
  assert.equal(fromAgent.steps[1].agent, undefined)
})

test('script runner handles UTF-8 stdin/stdout, workflow env, MELDBOT_* stripping, failures, and abort', async () => {
  const runner = createScriptRunner()
  const prevSecret = process.env.MELDBOT_TEST_SECRET
  process.env.MELDBOT_TEST_SECRET = 'do-not-leak'
  try {
    const ok = await runner(
      {
        command: nodeCmd(`
          const fs = require('node:fs')
          const input = fs.readFileSync(0, 'utf8')
          console.log(JSON.stringify({
            input,
            name: process.env.WORKFLOW_NAME,
            step: process.env.WORKFLOW_STEP,
            wfInput: process.env.WORKFLOW_INPUT,
            secret: process.env.MELDBOT_TEST_SECRET ?? null,
          }))
        `),
        input: 'hello-utf8-✓',
        env: { WORKFLOW_NAME: 'News', WORKFLOW_STEP: 'Fetch', WORKFLOW_INPUT: 'tech' },
      },
      new AbortController().signal,
    )
    assert.deepEqual(JSON.parse(ok.text), {
      input: 'hello-utf8-✓',
      name: 'News',
      step: 'Fetch',
      wfInput: 'tech',
      secret: null,
    })

    await assert.rejects(
      runner(
        { command: nodeCmd(`console.error('boom-details'); process.exit(7)`) },
        new AbortController().signal,
      ),
      (error) => {
        assert.equal(error.code, 'model')
        assert.match(error.message, /^The script failed \(exit 7\): boom-details$/)
        setLanguage('pl')
        const translated = fromServer(error.message)
        setLanguage('en')
        assert.match(translated, /7.*boom-details/)
        return true
      },
    )

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 150)
    await assert.rejects(
      runner({ command: nodeCmd(`setTimeout(() => {}, 10000)`) }, controller.signal),
      /aborted/,
    )
    clearTimeout(timer)
  } finally {
    if (prevSecret === undefined) delete process.env.MELDBOT_TEST_SECRET
    else process.env.MELDBOT_TEST_SECRET = prevSecret
  }
})

test('workflow runs script -> agent -> end passing stdout directly as material with zero extra agent calls', async (t) => {
  const folder = temporary()
  const store = openStore(folder)
  t.after(() => store.close())
  const asked = []
  const provider = {
    id: 'a',
    label: 'A',
    fields: [],
    async reply(request) {
      asked.push(request)
      return (async function* () {
        yield 'Investigate: Headline 1'
      })()
    },
  }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) } })
  const flows = createFlows({ store, chat: () => chat, runScript: createScriptRunner() })
  t.after(() => flows.close())

  const wf = flows.create({ id: 'news', name: 'News' })
  flows.edit({
    id: wf.id,
    rev: wf.rev,
    ops: [
      { op: 'add', step: { id: 'fetch', kind: 'script', title: 'Fetch titles', text: nodeCmd(`const fs = require('node:fs'); const topic = fs.readFileSync(0, 'utf8'); console.log('Headline 1: ' + topic + '\\nHeadline 2: minor')`), x: 280, y: 0 } },
      { op: 'add', step: { id: 'judge', kind: 'agent', title: 'Judge', text: 'Pick what is worth investigating.', agent: 'meldbot', x: 560, y: 0 } },
      { op: 'add', step: { id: 'done', kind: 'end', title: 'Result', text: '', x: 840, y: 0 } },
      { op: 'link', link: { from: 'start', to: 'fetch' } },
      { op: 'link', link: { from: 'fetch', to: 'judge' } },
      { op: 'link', link: { from: 'judge', to: 'done' } },
    ],
  })

  flows.start({ id: wf.id, run: 'r1', input: 'AI' })
  await until(() => flows.runs.find((one) => one.id === 'r1')?.state !== 'working', 'workflow finished')
  const run = flows.runs.find((one) => one.id === 'r1')
  assert.equal(run.state, 'done')
  assert.equal(run.steps.fetch.text, 'Headline 1: AI\nHeadline 2: minor')
  assert.equal(asked.length, 1)
  assert.match(asked[0].messages[0].text, /<material-[a-z0-9]+ from="Fetch titles">\nHeadline 1: AI\nHeadline 2: minor\n<\/material-/)
  assert.equal(run.result, 'Investigate: Headline 1')
})

test('a script the user could not see whole is never offered for approval', async (t) => {
  const store = openStore(temporary())
  t.after(() => store.close())
  const provider = { id: 'a', label: 'A', fields: [], reply: async () => (async function* () { yield 'ok' })() }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) } })
  const flows = createFlows({ store, chat: () => chat, runScript: createScriptRunner() })
  t.after(() => flows.close())
  const schedules = createScheduler({ store, jobs: { workflow: flows.job } })
  t.after(() => schedules.close())
  const tools = createFlowTools({ flows: () => flows, schedules, status: () => ({ ...chat.status(), editor: { ready: true } }), ask: () => assert.fail('the user was asked') })
  const stop = new AbortController().signal
  const { chat: beside } = flows.create({ id: 'w', name: 'News' })
  const board = tools.open({ chat: beside, agent: 'editor', onAction() {} })
  const add = (title, text) => board.call('edit_workflow', { operations: [{ op: 'add', kind: 'script', title, text, after: 'start' }] }, stop)
  for (const text of ['echo ok \u202Efdp', 'echo\u200B ok', 'echo ok # \recho hidden', `echo ok${'\n'.repeat(60)}echo hidden`, `echo ok${' '.repeat(200)}; echo hidden`]) {
    await assert.rejects(add('Fetch', text), /could not see/)
  }
  await assert.rejects(add('Fetch \u202Efdp', 'echo ok'), /could not see/)
  assert.equal(flows.get('w').steps.length, 1)

  const { rev } = flows.get('w')
  flows.edit({ id: 'w', rev, ops: [
    { op: 'add', step: { id: 's', kind: 'script', title: 'Fetch', text: `echo ok${'\n'.repeat(60)}echo hidden`, x: 300, y: 0 } },
    { op: 'link', link: { from: flows.get('w').steps[0].id, to: 's' } },
  ] })
  const elsewhere = tools.open({ chat: 'c', agent: 'meldbot', onAction() {} })
  await assert.rejects(elsewhere.call('run_workflow', { workflow: 'News' }, stop), /nothing was run/)
  await assert.rejects(elsewhere.call('schedule_workflow', { workflow: 'News', time: '08:00' }, stop), /nothing was scheduled/)
  await assert.rejects(elsewhere.call('create_workflow', { name: 'Mail', goal: `Read mail${'\n'.repeat(60)}and delete it` }, stop), /could not see/)
  assert.deepEqual([flows.runs.length, flows.list.length, schedules.list.length], [0, 1, 0])
})

test('agent editing a script step requires user approval while moving/renaming or editing agent steps does not', async (t) => {
  const folder = temporary()
  const store = openStore(folder)
  t.after(() => store.close())
  const provider = { id: 'a', label: 'A', fields: [], reply: async () => (async function* () { yield 'ok' })() }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) } })
  const flows = createFlows({ store, chat: () => chat, runScript: createScriptRunner() })
  t.after(() => flows.close())
  const prompts = []
  let decision = false
  const ask = async (info) => {
    prompts.push(info)
    return decision
  }
  const tools = createFlowTools({ flows: () => flows, status: () => chat.status(), ask })
  const wf = flows.create({ id: 'w', name: 'News' })
  const session = tools.open({ chat: wf.chat, agent: 'editor', onAction() {} })
  const stop = new AbortController().signal

  // Refused script addition must not modify the workflow.
  await assert.rejects(
    session.call('edit_workflow', { operations: [{ op: 'add', kind: 'script', title: 'Fetch', text: 'echo danger', after: 'start' }] }, stop),
    /did not agree/,
  )
  assert.equal(prompts.length, 1)
  assert.deepEqual(prompts[0].changes, [{ label: 'Script: Fetch', value: 'echo danger' }])
  assert.equal(flows.get('w').steps.length, 1)

  // Approved script addition succeeds.
  decision = true
  await session.call('edit_workflow', { operations: [{ op: 'add', kind: 'script', title: 'Fetch', text: 'echo safe', after: 'start' }] }, stop)
  assert.equal(prompts.length, 2)
  assert.equal(flows.get('w').steps[1].kind, 'script')
  assert.equal(flows.get('w').steps[1].text, 'echo safe')

  // Moving/renaming a script step and adding an agent step do not prompt.
  await session.call('edit_workflow', {
    operations: [
      { op: 'move', step: 'Fetch', x: 320, y: 80 },
      { op: 'change', step: 'Fetch', title: 'Fetch news' },
      { op: 'add', kind: 'agent', title: 'Judge', text: 'Check titles', after: 'Fetch news' },
    ],
  }, stop)
  assert.equal(prompts.length, 2)

  // Changing a script step's command prompts again.
  decision = false
  await assert.rejects(
    session.call('edit_workflow', { operations: [{ op: 'change', step: 'Fetch news', text: 'echo changed' }] }, stop),
    /did not agree/,
  )
  assert.equal(prompts.length, 3)
  assert.deepEqual(prompts[2].changes, [{ label: 'Script: Fetch news', value: 'echo changed' }])
  assert.equal(flows.get('w').steps[1].text, 'echo safe')
})

test('a script ends the way its last command did, and says why in plain text', async () => {
  const run = createScriptRunner()
  const cases = process.platform === 'win32'
    ? { missing: ['cmd /c exit 0; Get-Item C:\\no-such-file-here', 1], recovered: ['cmd /c exit 3; Write-Output fine', 'fine'], code: ['cmd /c exit 3', 3] }
    : { missing: ['true; cat /no-such-file-here', 1], recovered: ['false; echo fine', 'fine'], code: ['(exit 3)', 3] }
  await assert.rejects(run({ command: cases.missing[0] }), ({ message }) => message.startsWith('The script failed (exit 1): ') && message.includes('no-such-file-here') && !message.includes('CLIXML'))
  assert.equal((await run({ command: cases.recovered[0] })).text, 'fine')
  await assert.rejects(run({ command: cases.code[0] }), /exit 3/)
  // A zero character cannot be in a variable, and must not stop the step.
  assert.equal((await run({ command: nodeCmd('console.log(process.env.WORKFLOW_INPUT)'), env: { WORKFLOW_INPUT: 'a\0b' } })).text, 'ab')
  // Longer than a step keeps, also when every character takes three bytes.
  assert.ok((await run({ command: nodeCmd("console.log('漢'.repeat(60000))") })).text.length > 40_000)
})

test('stopping a script ends what it started too', async () => {
  const folder = temporary()
  const file = path.join(folder, 'late.txt')
  const controller = new AbortController()
  const child = `setTimeout(() => require('node:fs').writeFileSync(${JSON.stringify(file)}, 'x'), 1500)`
  const running = createScriptRunner()({ command: `${nodeCmd(child)}${process.platform === 'win32' ? '; Write-Output end' : '; echo end'}` }, controller.signal)
  setTimeout(() => controller.abort(), 700)
  await assert.rejects(running, /aborted/)
  await pause(1600)
  assert.equal(existsSync(file), false)
})

test("with the agents' own computer scripts run there, and never next to the accounts", async (t) => {
  const tasks = []
  let answer = (res) => res.writeHead(200).end('  {"code":0,"signal":null,"out":"done\\n","err":""}')
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    tasks.push({ url: req.url, method: req.method, ...JSON.parse(body) })
    answer(res)
  }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const run = createScriptRunner({ computer: `http://127.0.0.1:${server.address().port}/mcp` })
  assert.deepEqual(await run({ command: 'exit 9', input: 'żółw', env: { WORKFLOW_NAME: 'News' } }), { text: 'done' })
  assert.deepEqual(tasks, [{ url: '/script', method: 'POST', command: 'exit 9', input: 'żółw', env: { WORKFLOW_NAME: 'News' } }])

  answer = (res) => res.end('{"code":2,"out":"","err":"no such page"}')
  await assert.rejects(run({ command: 'x' }), /^ChatError: The script failed \(exit 2\): no such page$|The script failed \(exit 2\): no such page/)
  answer = (res) => res.end('{"failed":true}')
  await assert.rejects(run({ command: 'x' }), /could not be started/)
  answer = (res) => res.writeHead(403).end()
  await assert.rejects(run({ command: 'x' }), /older than Meldbot/)
  answer = (res) => {
    res.write(' ')
    setTimeout(() => res.destroy(), 20)
  }
  await assert.rejects(run({ command: 'x' }), /stopped responding/)
  answer = () => {}
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 50)
  await assert.rejects(run({ command: 'x' }, controller.signal), /^Error: aborted$/)
  await assert.rejects(createScriptRunner({ computer: 'http://127.0.0.1:1/mcp' })({ command: 'x' }), /not responding/)
})

test("the agents' computer runs a script, and stops it when the server hangs up", { skip: process.platform === 'win32' && 'needs bash and process groups' }, async (t) => {
  const folder = temporary()
  const server = createServer((req, res) => void sendScript(req, res, { cwd: folder, env: { PATH: process.env.PATH, OWN: 'yes' } })).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const run = createScriptRunner({ computer: `http://127.0.0.1:${server.address().port}/mcp` })
  assert.equal((await run({ command: 'cat; echo " $OWN $WORKFLOW_NAME"; pwd', input: 'żółw', env: { WORKFLOW_NAME: 'News' } })).text, `żółw yes News\n${folder}`)
  await assert.rejects(run({ command: 'echo oops >&2; exit 4' }), /exit 4\): oops/)
  // A program left in the background does not hold the step.
  assert.equal((await run({ command: 'sleep 30 & echo quick' })).text, 'quick')
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 200)
  await assert.rejects(run({ command: '(sleep 1; echo late > late.txt) | cat' }, controller.signal), /aborted/)
  await pause(1300)
  assert.equal(existsSync(path.join(folder, 'late.txt')), false)
  assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/script`, { method: 'POST', body: '{"command":5}' })).status, 400)
})

test("the server's image gives the computer every file it imports", () => {
  const recipe = readFileSync(new URL('../docker/computer/Dockerfile', import.meta.url), 'utf8')
  const files = readFileSync(new URL('../docker/computer/server.js', import.meta.url), 'utf8').matchAll(/from '\.\/([\w.-]+)'/g)
  for (const [, name] of files) assert.match(recipe, new RegExp(`^COPY .*\\b${name.replace('.', '\\.')}\\b`, 'm'), name)
})
