import assert from 'node:assert/strict'
import { test } from 'node:test'
import { replyView } from '../src/lib/useReplyView.ts'

const ask = { id: 'q', role: 'user', text: 'Plan for tomorrow?' }
const heard = { ...ask, delivery: 'received' }
const answer = { id: 'a', role: 'assistant', text: 'A walk' }
const chat = { messages: [ask] }

test('the agent waits for the receipt and then replies below the last bubble', () => {
  const sending = replyView(chat, { accepted: false, tail: [] })
  assert.equal(sending.delivery, 'pending')
  assert.equal(sending.working, false)
  assert.equal(sending.canRetry, false)
  const reading = replyView(chat, { accepted: true, tail: [] })
  assert.equal(reading.delivery, 'received')
  assert.equal(reading.receivedId, ask.id)
  assert.equal(reading.working, true)
  const writing = replyView(chat, { accepted: true, tail: [answer] })
  assert.equal(writing.delivery, undefined)
  assert.equal(writing.tail, answer)
  assert.equal(writing.working, true)
})

test('an instant reply waits for the bow, and the history shows the result right away', () => {
  const done = { messages: [heard, answer] }
  const nod = replyView(done, undefined, 'nod')
  assert.deepEqual(nod.rows, [heard])
  assert.equal(nod.delivery, 'received')
  assert.equal(nod.canRetry, false)
  assert.equal(nod.working, true)
  const dots = replyView(done, undefined, 'dots')
  assert.deepEqual(dots.rows, [heard, answer])
  assert.equal(dots.delivery, undefined)
  assert.equal(dots.working, true)
  const saved = replyView(done)
  assert.deepEqual(saved.rows, [heard, answer])
  assert.equal(saved.working, false)
  assert.equal(saved.canRetry, true)
})

test('with a follow-up the earlier steps stay, and only the last question has a status', () => {
  const note = { id: 'n', role: 'user', text: 'In the afternoon' }
  const pending = replyView(chat, { accepted: true, tail: [answer, note] })
  assert.equal(pending.delivery, 'pending')
  assert.equal(pending.receivedId, ask.id)
  assert.equal(pending.working, true)
  const read = { ...note, delivery: 'received' }
  const next = { ...answer, id: 'a2' }
  const accepted = replyView(chat, { accepted: true, tail: [answer, read, next] }, 'nod')
  assert.equal(accepted.receivedId, note.id)
  assert.deepEqual(accepted.rows, [ask, answer, read])
  assert.equal(accepted.delivery, 'received')
})

test('a stop or an error cuts the bow short and does not hide the last message', () => {
  for (const delivery of ['cancelled', 'failed', 'received']) {
    const stopped = replyView({ messages: [{ ...ask, delivery }] }, undefined, 'nod')
    assert.equal(stopped.delivery, delivery)
    assert.equal(stopped.working, false)
    assert.equal(stopped.canRetry, true)
  }
  const error = { ...answer, error: 'Reply stopped.' }
  const failed = replyView({ messages: [heard, error] }, undefined, 'nod')
  assert.equal(failed.tail, error)
  assert.equal(failed.working, false)
  assert.equal(failed.canRetry, true)
  assert.equal(failed.delivery, undefined)
})
