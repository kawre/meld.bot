// Logowanie do kont na serwerze: link i kod od programu, kod ze strony i to, co się dzieje, gdy coś pójdzie źle.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createChat } from '../core/chat.js'
import { createSignIn } from '../providers/signin.js'

const patience = { link: 5000, code: 5000, all: 10_000 }
/** Udawany program dostawcy; `line` to to, co użytkownik wkleił. */
const fake = (script) => () => spawn(process.execPath, ['-e', `const say = (t) => process.stdout.write(t); ${script}`], { stdio: ['pipe', 'pipe', 'inherit'] })
const PASTE = `
  say('Opening browser\\nhttps://claude.ai/oauth/au'); setTimeout(() => say('thorize?x=1\\nPaste code here > '), 50)
  process.stdin.on('data', (line) => {
    const code = String(line).trim()
    if (!code.includes('#')) return say("That doesn't look like the full code. Copy all of it.\\n")
    process.exit(code === 'dobry#kod' ? 0 : 1)
  })`

test('strona podaje kod: link w całości, niepełny kod można poprawić, dobry kończy logowanie', async () => {
  const signIn = createSignIn('claude', { launch: fake(PASTE), patience })
  assert.equal(signIn.state(), 'none')
  assert.deepEqual(await signIn.start(), { url: 'https://claude.ai/oauth/authorize?x=1', code: null })
  await assert.rejects(signIn.enter('dwa\nwiersze'), /nie wygląda na kod/)
  await assert.rejects(signIn.enter('niepelny'), /cały kod/)
  assert.equal(signIn.state(), 'waiting')
  await signIn.enter(' dobry#kod\n')
  assert.equal(signIn.state(), 'done')
  await assert.rejects(signIn.enter('dobry#kod'), /już się skończyło/)
})

test('odrzucony kod kończy logowanie, a następne zaczyna się od nowa', async () => {
  const signIn = createSignIn('claude', { launch: fake(PASTE), patience })
  await signIn.start()
  await assert.rejects(signIn.enter('zly#kod'), { code: 'invalid', message: /nie został przyjęty/ })
  assert.equal(signIn.state(), 'failed')
  await signIn.start()
  assert.equal(signIn.state(), 'waiting')
  await signIn.enter('dobry#kod')
})

test('program podaje kod do wpisania na stronie i sam zauważa, że logowanie się udało', async () => {
  const script = "say('\\x1b[94mhttps://auth.openai.com/codex/device\\x1b[0m\\n'); setTimeout(() => say('code (expires in 15 minutes)\\n \\x1b[94mIHRJ-B3GP5\\x1b[0m\\n'), 50); setTimeout(() => process.exit(0), 300)"
  const signIn = createSignIn('chatgpt', { launch: fake(script), patience })
  assert.deepEqual(await signIn.start(), { url: 'https://auth.openai.com/codex/device', code: 'IHRJ-B3GP5' })
  for (let i = 0; i < 100 && signIn.state() === 'waiting'; i++) await sleep(50)
  assert.equal(signIn.state(), 'done')
})

test('bez linku jest czytelny błąd, a porzucone logowanie samo się kończy', async () => {
  await assert.rejects(createSignIn('claude', { launch: fake("say('Error: no network\\n'); process.exit(1)"), patience }).start(), { code: 'network' })
  const signIn = createSignIn('claude', { launch: fake(PASTE), patience: { ...patience, all: 1500 } })
  await signIn.start()
  for (let i = 0; i < 100 && signIn.state() === 'waiting'; i++) await sleep(50)
  assert.equal(signIn.state(), 'failed')
})

test('poza kontenerem nie ma logowania w aplikacji', () => {
  const chat = createChat({ providers: [{ id: 'a', label: 'A', fields: [] }], settings: { load: () => ({ values: {} }), save() {} } })
  assert.throws(() => chat.signIn('a'), { code: 'not-found' })
})
