import assert from 'node:assert/strict'
import test from 'node:test'
import { createPushSync } from '../mobile/src/pushSync.ts'
import { browserPush } from '../src/lib/browserPush.ts'

function phone() {
  let disk = { on: false, targets: {} }
  const registered = new Map()
  const delivery = {
    token: async () => 'first',
    save: async (id, token) => registered.set(id, token),
    remove: async id => registered.delete(id),
  }
  const start = () => createPushSync(structuredClone(disk), state => { disk = structuredClone(state) }, delivery)
  return { start, registered, delivery }
}

test('failed registration survives restart and reconnect refreshes a rotated token', async () => {
  const { start, delivery, registered } = phone()
  const save = delivery.save
  delivery.save = async () => { throw Error('offline') }
  await assert.rejects(start().enable('a'), /offline/)
  delivery.save = save
  const push = start()
  assert.equal(push.read().on, true)
  await push.reconnect('a')
  assert.equal(registered.get('a'), 'first')
  delivery.token = async () => 'second'
  delivery.remove = async (id, token) => assert.equal(token, registered.get(id))
  await push.reconnect('a')
  assert.equal(registered.get('a'), 'second')
})

test('only failed removals retry, using the original token even when Expo is offline', async () => {
  const { start, delivery, registered } = phone()
  const push = start()
  await push.enable('a')
  await push.enable('b')
  delivery.token = async () => { throw Error('unavailable') }
  delivery.remove = async id => {
    if (id === 'b') throw Error('offline')
    registered.delete(id)
  }
  await assert.rejects(push.disable(['a', 'b']), /offline/)
  const retry = start()
  assert.equal(retry.read().on, false)
  assert.deepEqual(Object.keys(retry.read().targets), ['b'])
  delivery.remove = async (id, token) => {
    assert.equal(token, 'first')
    registered.delete(id)
  }
  await retry.reconnect('a')
  assert.equal(registered.size, 0)
  assert.deepEqual(retry.read().targets, {})
})

test('a late registration cannot overwrite off, and a late removal cannot overwrite on', async () => {
  const { start, delivery, registered } = phone()
  const push = start()
  for (const action of ['save', 'remove']) {
    const entered = Promise.withResolvers()
    const finish = Promise.withResolvers()
    const original = delivery[action]
    delivery[action] = async (...args) => {
      entered.resolve()
      await finish.promise
      await original(...args)
    }
    const first = action === 'save' ? push.enable('a') : push.disable(['a'])
    await entered.promise
    const last = action === 'save' ? push.disable(['a']) : push.enable('a')
    finish.resolve()
    await Promise.all([first, last])
    assert.equal(registered.has('a'), action === 'remove')
    assert.equal(push.read().on, registered.has('a'))
    delivery[action] = original
  }
})

test('browser retains the endpoint after local unsubscribe and retries before resubscribing', async () => {
  const disk = new Map()
  const storage = { getItem: key => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value), removeItem: key => disk.delete(key) }
  let found = { endpoint: 'url', unsubscribe: async () => { found = null } }
  const calls = []
  const delivery = {
    subscription: async () => found,
    remove: async () => { throw Error('offline') },
    subscribe: async key => calls.push(key),
  }
  const push = browserPush(storage, delivery)
  push.set(false)
  await assert.rejects(push.sync(), /offline/)
  assert.equal(found, null)
  const retry = browserPush(storage, delivery)
  delivery.remove = async endpoint => calls.push(endpoint)
  retry.set(true)
  await retry.sync('key')
  assert.deepEqual(calls, ['url', 'key'])
})

test('turning off supersedes pending saves even for servers no longer active', async () => {
  const { start, delivery } = phone()
  delivery.token = async () => { throw Error('offline') }
  await assert.rejects(start().enable('a'), /offline/)
  await assert.rejects(start().disable([]), /offline/)
  delivery.token = async () => 'first'
  const calls = []
  delivery.remove = async id => calls.push(id)
  await start().reconnect('a')
  assert.deepEqual(calls, ['a'])
})

test('browser re-enabling waits for an in-flight removal', async () => {
  const disk = new Map()
  const entered = Promise.withResolvers()
  const finish = Promise.withResolvers()
  const calls = []
  const push = browserPush({
    getItem: key => disk.get(key) ?? null,
    setItem: (key, value) => disk.set(key, value),
    removeItem: key => disk.delete(key),
  }, {
    subscription: async () => ({ endpoint: 'url', unsubscribe: async () => true }),
    remove: async () => {
      entered.resolve()
      await finish.promise
      calls.push('off')
    },
    subscribe: async () => calls.push('on'),
  })
  push.set(false)
  const off = push.sync()
  await entered.promise
  push.set(true)
  const on = push.sync('key')
  finish.resolve()
  await Promise.all([off, on])
  assert.deepEqual(calls, ['off', 'on'])
})

test('choosing which notifications registers again and is kept when switched off and on', async () => {
  const { start, delivery } = phone()
  const saved = []
  delivery.save = async (id, token, all) => saved.push([id, all])
  const push = start()
  await push.enable('a')
  await push.choose(true)
  await push.disable(['a'])
  await push.choose(true)
  await start().enable('a')
  assert.deepEqual(saved, [['a', false], ['a', true], ['a', true]])
})

test('browser keeps the choice of all notifications apart from the switch', () => {
  const disk = new Map()
  const push = browserPush({ getItem: key => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value), removeItem: key => disk.delete(key) }, {})
  assert.equal(push.all(), false)
  push.setAll(true)
  assert.deepEqual([push.all(), push.wanted()], [true, false])
})
