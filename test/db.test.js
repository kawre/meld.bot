import assert from 'node:assert/strict'
import { test } from 'node:test'

test('a queued IndexedDB flush retries changes after an abort and skips committed chats', async t => {
  const page = new EventTarget()
  const writes = []
  function result(value) {
    const request = { result: value }
    queueMicrotask(() => request.onsuccess())
    return request
  }
  const db = {
    transaction(_, mode) {
      if (!mode) return { objectStore: () => ({ getAll: () => result([]), get: () => result({ seq: 0 }) }) }
      const changes = []
      const transaction = { changes, objectStore: name => ({ put: value => changes.push([name, value]), delete: id => changes.push([name, id]) }) }
      writes.push(transaction)
      return transaction
    },
  }
  globalThis.indexedDB = { open: () => result(db) }
  globalThis.document = page
  globalThis.addEventListener = page.addEventListener.bind(page)
  t.after(() => {
    delete globalThis.indexedDB
    delete globalThis.document
    delete globalThis.addEventListener
  })
  const { storage } = await import('../src/lib/db.ts')
  await storage.load()
  const chat = { id: 'one', messages: [] }
  function save(seq, chats = [chat]) {
    storage.save({ chats, seq })
    page.dispatchEvent(new Event('pagehide'))
  }
  save(1)
  save(2)
  writes[0].onabort?.()
  assert.deepEqual(writes[1].changes, [['chats', chat], ['meta', { seq: 2 }]])
  writes[1].oncomplete()
  save(3)
  assert.deepEqual(writes[2].changes, [['meta', { seq: 3 }]])
  save(4, [])
  writes[2].oncomplete()
  writes[3].onabort?.()
  save(5, [])
  assert.deepEqual(writes[4].changes, [['chats', 'one'], ['meta', { seq: 5 }]])
  writes[4].oncomplete()
})
