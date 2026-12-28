import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { followLoading, LIMIT, reasonOf, SLOW } from '../electron/loading.js'
import { openMirror } from '../src/lib/mirror.ts'

const read = (file) => readFileSync(`${import.meta.dirname}/../${file}`, 'utf8')

function open(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] })
  const seen = []
  const contents = Object.assign(new EventEmitter(), {
    page: 'waiting',
    stops: 0,
    stop: () => contents.stops++,
    mainFrame: { executeJavaScript: async () => contents.page },
  })
  const loading = followLoading(contents, ({ phase, reason }) => seen.push(reason ? `${phase}: ${reason}` : phase))
  return {
    contents,
    seen,
    state: loading.read,
    start: () => contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false }),
    answer: (status = 200) => contents.emit('did-navigate', {}, 'https://a.example/', status),
    fail: (code, isMain = true) => contents.emit('did-fail-load', {}, code, '', '', isMain),
    async pass(time) {
      t.mock.timers.tick(time)
      await new Promise((resolve) => setImmediate(resolve))
    },
  }
}

test('a server that never answers is first slow and then failed, and the load stops', async (t) => {
  const { contents, seen, start, pass } = open(t)
  start()
  await pass(SLOW - 1)
  assert.deepEqual(seen, ['connecting'])
  await pass(1)
  assert.deepEqual(seen, ['connecting', 'slow'])
  await pass(LIMIT)
  assert.deepEqual(seen, ['connecting', 'slow', 'failed: silent'])
  assert.equal(contents.stops, 1)
})

test('the screen gives way only once the interface has something to show', async (t) => {
  const { contents, start, answer, pass, state } = open(t)
  start()
  answer()
  await pass(500)
  assert.equal(state().phase, 'connecting')
  assert.equal(state().arrived, true)
  contents.page = 'ready'
  await pass(100)
  assert.equal(state().phase, 'ready')
  await pass(2 * LIMIT)
  assert.equal(state().phase, 'ready')
})

test('an interface that never appears ends with a reason of its own', async (t) => {
  const { start, answer, pass, state } = open(t)
  start()
  answer()
  await pass(LIMIT)
  assert.deepEqual([state().phase, state().reason], ['failed', 'interface'])
})

test('an error answer and a page that is not Meldbot fail at once', async (t) => {
  const { contents, start, answer, pass, state } = open(t)
  start()
  answer(502)
  assert.deepEqual([state().phase, state().reason, state().status], ['failed', 'status', 502])
  start()
  assert.deepEqual([state().phase, state().reason, state().status], ['connecting', undefined, undefined])
  contents.page = 'foreign'
  answer()
  await pass(100)
  assert.deepEqual([state().phase, state().reason], ['failed', 'foreign'])
})

test('a failed load says why, and an interrupted one or a part of the page does not end the wait', (t) => {
  const { fail, start, state } = open(t)
  start()
  fail(-3)
  fail(-102, false)
  assert.equal(state().phase, 'connecting')
  fail(-102)
  assert.deepEqual([state().phase, state().reason], ['failed', 'refused'])
  assert.deepEqual([-118, -105, -106, -202, -101].map(reasonOf), ['silent', 'unknown', 'offline', 'certificate', 'interrupted'])
})

test('a cancelled refresh goes back to the open interface', async (t) => {
  const { contents, start, answer, fail, pass, state } = open(t)
  start()
  answer()
  contents.page = 'ready'
  await pass(100)
  start()
  assert.equal(state().phase, 'connecting')
  fail(-3)
  await pass(100)
  assert.equal(state().phase, 'ready')
})

test("a server's page cannot steer the connecting screen", () => {
  assert.doesNotMatch(read('electron/preload.cjs'), /connection/)
  assert.doesNotMatch(read('electron/connecting.js'), /ipcMain/)
  assert.match(read('connecting.html'), /src\/connect\/cover\.tsx/)
})

test('a status that never comes ends as no connection', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] })
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  const fetch = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  const mirror = await openMirror({ load: async () => ({}), save() {} }, { origin: 'http://a.example', password: '', fetch })
  mirror.start()
  await settle()
  assert.equal(mirror.read().online, null)
  t.mock.timers.tick(25_000)
  await settle()
  assert.equal(mirror.read().online, false)
  mirror.close()
})

test('retry skips the backoff and stays disconnected until the stream answers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  let attempts = 0
  let stream
  const fetch = async (url) => {
    if (url.endsWith('/status')) {
      if (++attempts === 1) throw new Error('offline')
      return Response.json({ locked: false })
    }
    return new Response(new ReadableStream({ start(controller) { stream = controller } }), { headers: { 'content-type': 'text/event-stream' } })
  }
  const mirror = await openMirror({ load: async () => ({}), save() {} }, { origin: '', password: '', fetch })
  t.after(() => mirror.close())
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  mirror.start()
  await settle()
  assert.equal(mirror.read().online, false)
  mirror.wake()
  await settle()
  assert.equal(attempts, 2)
  assert.equal(mirror.read().online, false)
  stream.enqueue(new TextEncoder().encode('data: {"store":"home","seq":1,"full":true}\n\n'))
  await settle()
  assert.equal(mirror.read().online, true)
})
