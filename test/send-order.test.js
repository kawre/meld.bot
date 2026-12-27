import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openMirror } from '../src/lib/mirror.ts'

async function queue(t, failures, cache = {}) {
  const attempts = []
  const mirror = await openMirror({ load: async () => cache, save: (next) => Object.assign(cache, next) }, {
    origin: '', password: '',
    async fetch(path, { body }) {
      if (path === '/api/send') {
        const { message } = JSON.parse(body)
        attempts.push(message.id)
        if (message.id === 'first' && failures-- > 0) throw new TypeError('offline')
      }
      return Response.json({})
    },
  })
  t.after(() => mirror.close())
  const send = (id, chat = 'c') => mirror.send({ chat, think: false, message: { id, role: 'user', text: id } })
  return { mirror, send, attempts }
}

test('a failed send blocks queued and new messages across retries without blocking another chat', async (t) => {
  const { mirror, send, attempts } = await queue(t, 2)
  send('first')
  send('second')
  await mirror.stop('c')
  assert.equal(mirror.read().chats[0].messages[0].delivery, 'failed')
  assert.equal(mirror.read().turns.c, undefined)
  send('third')
  send('other', 'd')
  await Promise.all([mirror.stop('c'), mirror.stop('d')])
  assert.deepEqual(attempts, ['first', 'other'])
  assert.ok(mirror.resend('c'))
  await mirror.stop('c')
  assert.deepEqual(attempts, ['first', 'other', 'first'])
  assert.ok(mirror.resend('c'))
  assert.equal(mirror.resend('c'), false)
  await mirror.stop('c')
  assert.deepEqual(attempts, ['first', 'other', 'first', 'first', 'second', 'third'])
})

test('discard after restart only removes the failed message and resumes in order', async (t) => {
  const cache = {}
  const original = await queue(t, 1, cache)
  original.send('first')
  original.send('second')
  original.send('third')
  await original.mirror.stop('c')
  original.mirror.close()
  const { mirror, attempts } = await queue(t, 0, structuredClone(cache))
  mirror.discard('c', 'second')
  await mirror.stop('c')
  assert.deepEqual(attempts, [])
  mirror.discard('c', 'first')
  await mirror.stop('c')
  assert.deepEqual(attempts, ['second', 'third'])
  assert.deepEqual(mirror.read().unsent.map((item) => item.message.id), attempts)
})
