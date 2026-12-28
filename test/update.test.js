// Updating a server: automatically from a release and by hand with a version in progress.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { bundle, connect, deploy, installCommand, parcel } from '../docker/deploy.js'
import { listFiles, readDraft, release, sign, start } from '../docker/sign.js'
import app from '../package.json' with { type: 'json' }
import { createApi } from '../server/api.js'
import { createUpdates } from '../server/updates.js'
import { isNewer } from '../src/lib/version.ts'

const root = path.join(import.meta.dirname, '..')

async function run(command, args, env) {
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (out += text))
  const [code] = await once(child, 'close')
  return { code, out }
}

test('an update replaces, refuses and brings back versions', { skip: process.platform !== 'linux' && 'needs Linux' }, async () => {
  const { code, out } = await run('bash', ['test/update.sh'])
  assert.equal(code, 0, out)
})

test('a release is signed whole, with its version, and only while it is a draft', async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-test-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const key = path.join(folder, 'key')
  for (const name of ['key', 'other']) assert.equal((await run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path.join(folder, name)])).code, 0)
  for (const name of ['install.sh', 'meldbot-server.tgz']) writeFileSync(path.join(folder, name), name)
  const publicKey = (name) => readFileSync(path.join(folder, `${name}.pub`), 'utf8')
  const names = sign(folder, '1.5.0', key, publicKey('key')).map((file) => path.basename(file))
  assert.deepEqual(names, ['install.sh', 'meldbot-server.tgz', 'meldbot.sums', 'meldbot.sums.sig'])
  const sum = (text) => createHash('sha256').update(text).digest('hex')
  assert.equal(readFileSync(path.join(folder, 'meldbot.sums'), 'utf8'), `meldbot 1.5.0\n${sum('install.sh')}  install.sh\n${sum('meldbot-server.tgz')}  meldbot-server.tgz\n`)
  assert.equal(listFiles('1.5.0', []), 'meldbot 1.5.0\n')
  assert.throws(() => sign(folder, '1.5.0', key, publicKey('other')), /nothing was published/)

  const commit = 'a'.repeat(40)
  assert.equal(readDraft('v1.5.0', { isDraft: true, targetCommitish: commit }), commit)
  assert.throws(() => readDraft('v1.5.0', { isDraft: false, targetCommitish: commit }), /already published/)
  assert.throws(() => readDraft('v1.5.0', { isDraft: true, targetCommitish: 'main' }), /which commit/)
})

test('a draft is built from its own commit, signed after a yes, and only then published', async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-test-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const key = path.join(folder, 'key')
  assert.equal((await run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key])).code, 0)
  const commit = 'b'.repeat(40)
  async function publish({ tag = 'v1.5.0', answer = tag, built = '1.5.0', signed = true, own = key } = {}) {
    const calls = []
    let copy
    const fake = (command, args, options = {}) => {
      if (command === 'ssh-keygen') return start(command, args, options)
      calls.push([command, ...args].join(' '))
      if (args[1] === 'view') return JSON.stringify({ isDraft: true, targetCommitish: commit })
      if (args[0] === 'describe') return 'v1.4.1'
      if (args.includes('worktree')) {
        assert.equal(args.at(-1), commit)
        copy = args.at(-2)
        mkdirSync(path.join(copy, 'docker'), { recursive: true })
        writeFileSync(path.join(copy, 'package.json'), JSON.stringify({ version: built }))
        if (signed) writeFileSync(path.join(copy, 'docker', 'release.pub'), readFileSync(`${key}.pub`))
      }
      if (command === 'npm run package:server') {
        assert.equal(options.cwd, copy)
        mkdirSync(path.join(copy, 'release', 'server'), { recursive: true })
        for (const name of ['install.sh', 'meldbot-server.tgz']) writeFileSync(path.join(copy, 'release', 'server', name), name)
      }
      if (args[1] === 'upload') for (const name of ['install.sh', 'meldbot-server.tgz', 'meldbot.sums', 'meldbot.sums.sig']) assert.ok(args.some((file) => path.basename(file) === name && existsSync(file)), name)
      return ''
    }
    const error = await release(tag, { key: own, run: fake, ask: async () => answer, say() {} }).then(() => null, ({ message }) => message)
    if (copy) assert.equal(existsSync(copy), false, 'the copy was left behind')
    return { error, calls, sent: calls.filter((call) => /release (upload|edit)/.test(call)).map((call) => call.split(' ').slice(0, 4).join(' ')) }
  }

  assert.deepEqual((await publish()).sent, ['gh release upload v1.5.0', 'gh release edit v1.5.0'])
  for (const [options, message] of [
    [{ answer: 'yes' }, /Nothing was signed/],
    [{ built: '1.4.1' }, /has version 1\.4\.1/],
    [{ signed: false }, /no docker\/release\.pub/],
    [{ tag: 'latest' }, /Which release/],
    [{ own: path.join(folder, 'none') }, /no key/],
  ]) {
    const { error, sent } = await publish(options)
    assert.match(error, message)
    assert.deepEqual(sent, [])
  }
  assert.ok(!(await publish({ answer: '' })).calls.some((call) => call.includes('worktree')), 'something was built without a yes')
  assert.throws(() => start('no-such-program', []), /Could not start/)
})

test('a version in progress is one line about it and separate code for the server and the computer', () => {
  const files = ['compose.yaml', 'core/a.js', 'docker/server.Dockerfile', 'docker/computer/Dockerfile', 'docker/computer/server.js']
    .map((name) => ({ name, data: Buffer.from(`${name}\n`) }))
  const data = parcel(files)
  const end = data.indexOf('\n')
  const [, first, second, recipe, now] = data.toString('utf8', 0, end).match(/^meldbot-dev ([0-9]{1,8}) ([0-9]{1,8}) ([0-9a-f]{64}) ([01])$/)
  assert.equal(data.length, end + 1 + Number(first) + Number(second))
  const names = (from, size) => {
    const tar = gunzipSync(data.subarray(from, from + Number(size)))
    return files.map(({ name }) => name).concat('Dockerfile', 'server.js').filter((name) => [...Array(tar.length / 512).keys()].some((block) => tar.toString('utf8', block * 512, block * 512 + name.length + 1) === `${name}\0`))
  }
  assert.deepEqual(names(end + 1, first), ['compose.yaml', 'core/a.js', 'docker/server.Dockerfile'])
  assert.deepEqual(names(end + 1 + Number(first), second), ['Dockerfile', 'server.js'])
  // The same as `cat compose.yaml docker/server.Dockerfile docker/computer/Dockerfile | sha256sum` in update.sh.
  assert.equal(recipe, createHash('sha256').update('compose.yaml\ndocker/server.Dockerfile\ndocker/computer/Dockerfile\n').digest('hex'))
  assert.equal(now, '0')
  assert.deepEqual(parcel(files), data)
  assert.match(parcel(files, { now: true }).toString('utf8', 0, end), / 1$/)
})

test('a full install carries what a release has, and runs only from the folder the server made', () => {
  const files = ['docker/get.sh', 'docker/update.sh', 'compose.yaml'].map((name) => ({ name, data: Buffer.from(`${name}\n`) }))
  const tar = bundle(files)
  const text = tar.toString('latin1')
  for (const name of ['meldbot-server.tgz', 'install.sh', 'update.sh']) assert.ok(text.includes(`${name}\0`), name)
  assert.ok(text.includes('docker/get.sh\n') && text.includes('docker/update.sh\n'))
  assert.deepEqual(bundle(files), tar)
  assert.match(installCommand('/tmp/tmp.aB1', false), /^sudo env bash \/tmp\/tmp\.aB1\/update\.sh full \/tmp\/tmp\.aB1;/)
  assert.match(installCommand('/tmp/tmp.aB1', true), /^sudo env MELDBOT_NOW=1 bash /)
  for (const folder of ['', '/tmp/a b', '/tmp/a;reboot', 'tmp']) assert.throws(() => installCommand(folder, false))
})

test('deploying sends the code alone, or everything and then installs it with a terminal for the password', async () => {
  const files = ['docker/get.sh', 'docker/update.sh', 'compose.yaml', 'docker/server.Dockerfile', 'docker/computer/Dockerfile'].map((name) => ({ name, data: Buffer.from(name) }))
  const calls = []
  const ssh = async (command, options) => {
    calls.push({ command, ...options })
    return options.quiet ? '/tmp/tmp.x1' : ''
  }
  await deploy(files, { now: true }, ssh, () => {})
  await deploy(files, { full: true }, ssh, () => {})
  const [code, send, install] = calls
  assert.equal(calls.length, 3)
  assert.equal(code.command, 'sudo -n /usr/local/lib/meldbot/update dev')
  assert.deepEqual(code.input, parcel(files, { now: true }))
  assert.deepEqual(send.input, bundle(files))
  assert.ok(send.options.includes('BatchMode=yes'))
  assert.deepEqual([install.command, install.options, install.input], [installCommand('/tmp/tmp.x1', false), ['-t'], undefined])
})

test('a command on the server gets what it is sent, and its failure stops the deploy', async () => {
  const args = []
  const node = (script) => connect('name@server', (list, options) => {
    args.push(list)
    return spawn(process.execPath, ['-e', script], options)
  })
  assert.equal(await node('process.stdin.pipe(process.stdout)')('cat', { options: ['-t'], input: Buffer.from('hello\n'), quiet: true }), 'hello')
  assert.deepEqual(args[0], ['-t', '-o', 'ConnectTimeout=15', 'name@server', 'cat'])
  await assert.rejects(node('process.exit(3)')('false', { quiet: true }), /was not installed/)
  await assert.rejects(connect('server', (_, options) => spawn('no-such-program', [], options))('true', { quiet: true }), /Could not start ssh/)
})

test('an update waits until agents finish writing', async (t) => {
  // The shape of the first event is checked against the real server in api.test.js and hub.test.js.
  const answers = []
  const server = createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${encodeURIComponent('zażółć code')}`) return res.writeHead(401).end()
    res.write(`data: ${JSON.stringify({ store: 's', chats: [{ text: 'ż'.repeat(50_000) }], turns: answers.shift() ?? {} })}\n\n`)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const busy = (seconds, code = 'zażółć code') =>
    run(process.execPath, ['docker/busy.js', String(seconds)], { PORT: String(server.address().port), MELDBOT_PASSWORD: code })

  assert.deepEqual(await busy(0), { code: 0, out: '' })
  answers.push({ chat: {} })
  assert.equal((await busy(0)).code, 75)
  answers.push({ chat: {} })
  assert.deepEqual(await busy(30), { code: 0, out: 'Agents are writing. Waiting until they finish.\n' })
  // It cannot tell, which must not look like "still writing": a broken server has to be updatable.
  assert.equal((await busy(0, 'wrong')).code, 1)
})

test('the interface asks for an update and follows it, and the host has the last word', async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-test-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const file = path.join(folder, 'status')
  const request = path.join(folder, 'update')
  let location = 'https://github.com/kawre/meld.bot/releases/tag/v99.1.0'
  const make = () => createUpdates({ folder, status: folder, fetch: async () => ({ headers: new Headers(location && { location }) }) })
  const updates = make()
  const hub = { snapshot: () => ({}), subscribe: () => () => {} }
  const handle = createApi({ hub, chat: { status: () => ({}) }, updates })
  const ask = async (method, name = 'update') => {
    const response = await handle(new Request(`http://localhost/api/${name}`, method === 'POST' ? { method, body: '{}', headers: { 'content-type': 'application/json' } } : {}))
    return { http: response.status, ...(await response.json()) }
  }
  const old = (name, hours) => utimesSync(name, new Date(), new Date(Date.now() - hours * 3_600_000))

  // Without the host's file nobody would answer, so there is no button.
  assert.equal((await ask('GET', 'status')).updates, false)
  assert.equal((await ask('GET')).http, 404)
  assert.equal((await ask('POST')).http, 503)
  assert.equal(existsSync(request), false)

  writeFileSync(file, 'idle\n')
  assert.equal((await ask('GET', 'status')).updates, true)
  assert.deepEqual(await ask('GET'), { http: 200, current: app.version, latest: '99.1.0', state: 'idle' })
  assert.equal((await ask('POST')).state, 'checking')
  assert.equal(existsSync(request), true)
  old(request, 1)
  assert.equal((await ask('GET')).state, 'error')

  rmSync(request)
  writeFileSync(file, 'updating 99.1.0\n')
  assert.deepEqual(await ask('POST'), { http: 200, current: app.version, latest: '99.1.0', state: 'updating', version: '99.1.0' })
  assert.equal(existsSync(request), false)
  old(file, 5)
  assert.equal(updates.state().state, 'error')
  writeFileSync(file, 'nonsense <b>\n')
  assert.deepEqual(updates.state(), { state: 'idle' })

  location = 'https://github.com/login'
  assert.equal(await make().latest(), null)
  location = undefined
  const offline = make()
  assert.equal(await offline.latest(), null)
  location = 'https://github.com/kawre/meld.bot/releases/tag/v99.2.0'
  assert.equal(await offline.latest(), '99.2.0')
})

test('a server in a container introduces itself with the name of its computer', async (t) => {
  const { createBackend } = await import('../server/backend.js')
  const nameOf = async (env) => {
    const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-test-'))
    const backend = createBackend({ folder, env })
    t.after(() => { backend.close(); rmSync(folder, { recursive: true, force: true }) })
    return (await (await backend.api(new Request('http://localhost/api/status'))).json()).name
  }
  assert.equal(await nameOf({ MELDBOT_NAME: 'vps-7' }), 'vps-7')
  assert.equal(await nameOf({ MELDBOT_NAME: '' }), os.hostname())
  assert.match(readFileSync('compose.yaml', 'utf8'), /MELDBOT_NAME: \$\{MELDBOT_NAME:-\}/)
  assert.match(readFileSync('docker/install.sh', 'utf8'), /put MELDBOT_NAME "\$\(hostname\)"/)
})

test('a release is newer by its numbers', () => {
  assert.equal(isNewer('1.10.0', '1.9.3'), true)
  assert.equal(isNewer('2.0.0', '1.9.3'), true)
  assert.equal(isNewer('1.9.3', '1.9.3'), false)
  assert.equal(isNewer('1.9.3', '1.10.0'), false)
})
