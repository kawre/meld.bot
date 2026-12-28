import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { build } from 'vite'
import { createApi } from '../server/api.js'
import { readBuild } from '../server/build.js'
import { followBuild, renewWorker } from '../src/lib/renewal.ts'
import { hold, isUnsaved, noteTyping } from '../src/lib/unsaved.ts'

const root = path.join(import.meta.dirname, '..')

const memory = () => {
  const saved = new Map()
  return { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => void saved.set(key, value) }
}

function follow(t, options = {}) {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const seen = { renewed: 0, reloaded: 0 }
  const storage = memory()
  const start = (build) => followBuild({
    build,
    isUnsaved: () => false,
    renew: async () => void seen.renewed++,
    reload: () => void seen.reloaded++,
    storage: () => storage,
    ...options,
  })
  const pass = async (time = 0) => {
    t.mock.timers.tick(time)
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
  }
  return { seen, start, pass }
}

test('the server says which build of the interface it hands out, and any change to it makes another one', async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const make = async (name, color) => {
    const outDir = path.join(folder, name)
    const paint = { name: 'paint', transform: (code, id) => (id.endsWith('src/styles.css') ? `${code}\n.paint { color: ${color} }` : undefined), enforce: 'pre' }
    await build({ root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'silent', plugins: [paint], build: { outDir, emptyOutDir: true } })
    return outDir
  }
  const first = await make('first', 'red')
  const again = await make('again', 'red')
  const second = await make('second', 'blue')
  assert.match(readBuild(first), /^[0-9a-f]{16}$/)
  assert.equal(readBuild(again), readBuild(first))
  assert.notEqual(readBuild(second), readBuild(first))
  assert.equal(readBuild(path.join(folder, 'none')), undefined)

  let dist = first
  const hub = { snapshot: () => ({}), subscribe: () => () => {} }
  const handle = createApi({ hub, chat: { status: () => ({}) }, build: () => readBuild(dist) })
  const served = async () => (await (await handle(new Request('http://localhost/api/status'))).json()).build
  assert.equal(await served(), readBuild(first))
  dist = second
  assert.equal(await served(), readBuild(second))
})

test('a window reloads into the new build at once, and only once for each build', async (t) => {
  const { seen, start, pass } = follow(t)
  start('b')
  await pass()
  assert.deepEqual(seen, { renewed: 1, reloaded: 1 })
  await pass(60_000)
  start('b')
  await pass(60_000)
  assert.deepEqual(seen, { renewed: 1, reloaded: 1 })
  start('c')
  await pass()
  assert.equal(seen.reloaded, 2)
})

test('a window with something unsaved waits, also when the user starts writing halfway', async (t) => {
  let unsaved = true
  let ready
  const { seen, start, pass } = follow(t, { isUnsaved: () => unsaved, renew: () => new Promise((resolve) => (ready = resolve)) })
  start('b')
  await pass(60_000)
  assert.equal(ready, undefined)
  unsaved = false
  await pass(2000)
  unsaved = true
  ready()
  await pass(2000)
  assert.equal(seen.reloaded, 0)
  unsaved = false
  await pass(2000)
  ready()
  await pass()
  assert.equal(seen.reloaded, 1)
})

test('a window does not reload after losing the server, or when it cannot remember that it did', async (t) => {
  let ready
  const { seen, start, pass } = follow(t, { renew: () => new Promise((resolve) => (ready = resolve)) })
  const stop = start('b')
  stop()
  ready()
  await pass(60_000)
  assert.equal(seen.reloaded, 0)

  const blocked = { getItem: () => null, setItem() { throw new Error('blocked') } }
  for (const storage of [() => blocked, () => { throw new Error('blocked') }]) {
    followBuild({ build: 'b', isUnsaved, renew: async () => {}, reload: () => seen.reloaded++, storage })
    await pass(60_000)
  }
  assert.equal(seen.reloaded, 0)
})

test('a failed download of the new files still ends with one reload', async (t) => {
  const { seen, start, pass } = follow(t, { renew: async () => { throw new Error('offline') } })
  start('b')
  await pass()
  await pass(60_000)
  assert.equal(seen.reloaded, 1)
})

test('the new service worker takes over before the reload', async () => {
  const worker = Object.assign(new EventTarget(), { state: 'installing', sent: [], postMessage(message) { this.sent.push(message) } })
  const turn = (state) => {
    worker.state = state
    worker.dispatchEvent(new Event('statechange'))
  }
  const registration = { installing: null, waiting: null, update: async () => void (registration.installing = worker) }
  let done = false
  const renewed = renewWorker({ getRegistration: async () => registration }).then(() => (done = true))
  await new Promise(setImmediate)
  assert.deepEqual(worker.sent, [])
  Object.assign(registration, { installing: null, waiting: worker })
  turn('installed')
  await new Promise(setImmediate)
  assert.deepEqual(worker.sent, [{ type: 'SKIP_WAITING' }])
  assert.equal(done, false)
  turn('activated')
  await renewed

  await renewWorker(undefined)
  await renewWorker({ getRegistration: async () => undefined })
})

test('text in a field and unfinished work count as unsaved until they are gone', () => {
  const field = { value: 'Hello', type: 'textarea', isConnected: true }
  assert.equal(isUnsaved(), false)
  noteTyping({ target: field })
  assert.equal(isUnsaved(), true)
  field.value = ''
  assert.equal(isUnsaved(), false)
  field.value = 'Again'
  noteTyping({ target: field })
  field.isConnected = false
  assert.equal(isUnsaved(), false)
  noteTyping({ target: { value: 'on', type: 'checkbox', isConnected: true } })
  assert.equal(isUnsaved(), false)
  const release = hold()
  assert.equal(isUnsaved(), true)
  release()
  assert.equal(isUnsaved(), false)
})
