import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.join(import.meta.dirname, '..')
const skip = process.platform !== 'linux' && 'the installer works only on Linux'
const OTHER = 'https://home.tail1.ts.net:8443 (tailnet only)\n|-- / proxy http://127.0.0.1:3773\n\n'

function stage(t, { status = '', taken = [], refuses = false, broken = false } = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-https-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  mkdirSync(`${folder}/bin`)
  writeFileSync(`${folder}/status`, status)
  writeFileSync(`${folder}/taken`, taken.map((port) => `${port}\n`).join(''))
  const add = (name, text) => writeFileSync(`${folder}/bin/${name}`, `#!/usr/bin/env bash\n${text}\n`, { mode: 0o755 })
  add('tailscale', `
case "$*" in
  "serve status") cat "$STAGE/status" ;;
  *" off") echo "$*" >> "$STAGE/log" ;;
  *) echo "$*" >> "$STAGE/log"
    ${refuses ? 'echo "To enable, visit: https://login.tailscale.com/f/serve"; exit 1' : `port=\${3#--https=}; [ "$port" = 443 ] && port= || port=:$port
    printf 'https://home.tail1.ts.net%s (tailnet only)\\n|-- / proxy %s\\n' "$port" "$4" >> "$STAGE/status"`} ;;
esac`)
  add('ss', 'grep -x "${2##*:}" "$STAGE/taken" || true')
  add('sleep', '')
  add('curl', `echo "$*" >> "$STAGE/curl"; ${broken ? 'exit 60' : 'exit 0'}`)
  const read = (name) => (existsSync(`${folder}/${name}`) ? readFileSync(`${folder}/${name}`, 'utf8') : '')
  const run = () => spawnSync('bash', ['docker/https.sh', '100.64.0.1', '5173'], { cwd: root, encoding: 'utf8', env: { ...process.env, STAGE: folder, PATH: `${folder}/bin:${process.env.PATH}` } })
  return { read, run }
}

test('the installer turns on HTTPS in the Tailscale network, once', { skip }, (t) => {
  const { read, run } = stage(t)
  for (let i = 0; i < 2; i++) {
    const { status, stdout } = run()
    assert.deepEqual([status, stdout], [0, 'https://home.tail1.ts.net\n'])
  }
  assert.equal(read('log'), 'serve --bg --https=443 http://100.64.0.1:5173\n')
  assert.match(read('curl'), /--resolve home\.tail1\.ts\.net:443:100\.64\.0\.1 https:\/\/home\.tail1\.ts\.net\/\n/)
})

test('HTTPS leaves the ports of other programs alone', { skip }, (t) => {
  const { read, run } = stage(t, { status: OTHER, taken: [443, 8443] })
  assert.equal(run().stdout, 'https://home.tail1.ts.net:8444\n')
  assert.equal(read('log'), 'serve --bg --https=8444 http://100.64.0.1:5173\n')
  assert.ok(read('status').startsWith(OTHER))
})

test('an address open to the whole internet is not taken for a private one', { skip }, (t) => {
  const { run } = stage(t, { status: 'https://home.tail1.ts.net (Funnel on)\n|-- / proxy http://100.64.0.1:5173\n\n', taken: [443] })
  assert.equal(run().stdout, 'https://home.tail1.ts.net:8443\n')
})

test('without HTTPS in Tailscale the installer says how to turn it on', { skip }, (t) => {
  const { status, stdout, stderr } = stage(t, { refuses: true }).run()
  assert.deepEqual([status, stdout], [1, ''])
  assert.match(stderr, /login\.tailscale\.com\/f\/serve[\s\S]*HTTPS Certificates/)
})

test('an address that does not work is taken back, but only a new one', { skip }, (t) => {
  const fresh = stage(t, { broken: true })
  assert.equal(fresh.run().status, 1)
  assert.match(fresh.read('log'), /--https=443 off\n$/)
  const old = stage(t, { broken: true, status: OTHER.replace('127.0.0.1:3773', '100.64.0.1:5173') })
  assert.equal(old.run().status, 1)
  assert.equal(old.read('log'), '')
})

test('the QR code leads to the HTTPS address when there is one', () => {
  const show = (env) => spawnSync(process.execPath, ['server/code.js'], { cwd: root, encoding: 'utf8', env: { ...process.env, MELDBOT_PASSWORD: 'example-password', MELDBOT_URL: 'http://100.64.0.1:5173', ...env } }).stdout
  assert.match(show({ MELDBOT_HTTPS_URL: 'https://home.tail1.ts.net:8444' }), /Server URL: https:\/\/home\.tail1\.ts\.net:8444\n/)
  assert.match(show({ MELDBOT_HTTPS_URL: '' }), /Server URL: http:\/\/100\.64\.0\.1:5173\n/)
})

test('pairing uses the configured HTTPS origin even on a direct HTTP connection', async () => {
  const { serverOrigin } = await import('../server/origin.js')
  const { createApi } = await import('../server/api.js')
  const direct = 'http://100.64.0.1:5173'
  const secure = 'https://home.tail1.ts.net:8443'
  const status = async (env) => {
    const api = createApi({ hub: {}, chat: { status: () => ({}) }, serverUrl: serverOrigin(env) })
    const response = await api(new Request(direct + '/api/status', {
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'wrong.example' },
    }))
    return (await response.json()).httpsOrigin
  }
  assert.equal(await status({ MELDBOT_URL: direct, MELDBOT_HTTPS_URL: secure + '/' }), secure)
  assert.equal(await status({ MELDBOT_URL: 'chat.example/path' }), 'https://chat.example')
  assert.equal(await status({ MELDBOT_URL: direct }), undefined)
  assert.equal(await status({ MELDBOT_HTTPS_URL: 'https://user:pass@example.com' }), undefined)
  assert.equal(await status({}), undefined)
})
