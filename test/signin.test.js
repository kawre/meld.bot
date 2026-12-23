// Signing in to accounts on the server: the link and code from the program, the code from the page, and what happens when something goes wrong.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createChat } from '../core/chat.js'
import { createSignIn } from '../providers/signin.js'

const patience = { link: 5000, code: 5000, all: 10_000 }
/** A fake provider program; `line` is what the user pasted. */
const fake = (script) => () => spawn(process.execPath, ['-e', `const say = (t) => process.stdout.write(t); ${script}`], { stdio: ['pipe', 'pipe', 'inherit'] })
const PASTE = `
  say('Opening browser\\nhttps://claude.ai/oauth/au'); setTimeout(() => say('thorize?x=1\\nPaste code here > '), 50)
  process.stdin.on('data', (line) => {
    const code = String(line).trim()
    if (!code.includes('#')) return say("That doesn't look like the full code. Copy all of it.\\n")
    process.exit(code === 'good#code' ? 0 : 1)
  })`

test('the page gives a code: the link is whole, an incomplete code can be corrected, a good one ends the sign-in', async () => {
  const signIn = createSignIn('claude', { launch: fake(PASTE), patience })
  assert.equal(signIn.state(), 'none')
  assert.deepEqual(await signIn.start(), { url: 'https://claude.ai/oauth/authorize?x=1', code: null })
  await assert.rejects(signIn.enter('two\nlines'), /does not look like a code/)
  await assert.rejects(signIn.enter('incomplete'), /whole code/)
  assert.equal(signIn.state(), 'waiting')
  await signIn.enter(' good#code\n')
  assert.equal(signIn.state(), 'done')
  await assert.rejects(signIn.enter('good#code'), /has already ended/)
})

test('a rejected code ends the sign-in, and the next one starts afresh', async () => {
  const signIn = createSignIn('claude', { launch: fake(PASTE), patience })
  await signIn.start()
  await assert.rejects(signIn.enter('bad#code'), { code: 'invalid', message: /was not accepted/ })
  assert.equal(signIn.state(), 'failed')
  await signIn.start()
  assert.equal(signIn.state(), 'waiting')
  await signIn.enter('good#code')
})

test('the program gives a code to type on the page and notices by itself that the sign-in succeeded', async () => {
  const script = "say('\\x1b[94mhttps://auth.openai.com/codex/device\\x1b[0m\\n'); setTimeout(() => say('code (expires in 15 minutes)\\n \\x1b[94mIHRJ-B3GP5\\x1b[0m\\n'), 50); setTimeout(() => process.exit(0), 300)"
  const signIn = createSignIn('chatgpt', { launch: fake(script), patience })
  assert.deepEqual(await signIn.start(), { url: 'https://auth.openai.com/codex/device', code: 'IHRJ-B3GP5' })
  for (let i = 0; i < 100 && signIn.state() === 'waiting'; i++) await sleep(50)
  assert.equal(signIn.state(), 'done')
})

test('without a link there is a readable error, and an abandoned sign-in ends by itself', async () => {
  await assert.rejects(createSignIn('claude', { launch: fake("say('Error: no network\\n'); process.exit(1)"), patience }).start(), { code: 'network' })
  const signIn = createSignIn('claude', { launch: fake(PASTE), patience: { ...patience, all: 1500 } })
  await signIn.start()
  for (let i = 0; i < 100 && signIn.state() === 'waiting'; i++) await sleep(50)
  assert.equal(signIn.state(), 'failed')
})

test('outside the container there is no sign-in inside the app', () => {
  const chat = createChat({ providers: [{ id: 'a', label: 'A', fields: [] }], settings: { load: () => ({ values: {} }), save() {} } })
  assert.throws(() => chat.signIn('a'), { code: 'not-found' })
})
