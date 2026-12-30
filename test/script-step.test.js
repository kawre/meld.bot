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
    { op: 'add', step: { id: 'fetch', kind: 'script', title: 'Fetch', text: '', agent: 'meldbot', x: 280, y: 0 } },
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
    { op: 'add', step: { id: 's', kind: 'agent', title: 'Step', text: 'echo hi', agent: 'meldbot', x: 280, y: 0 } },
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
