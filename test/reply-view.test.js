import assert from 'node:assert/strict'
import { test } from 'node:test'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { replyView, useReplyView } from '../src/lib/useReplyView.ts'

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

async function watched(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  globalThis.window ??= { HTMLIFrameElement: class {} }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const page = { nodeType: 9, addEventListener() {} }
  const root = createRoot({ nodeType: 1, tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page, addEventListener() {} })
  t.after(() => act(() => root.unmount()))
  let view
  const Screen = ({ chat, turn }) => {
    view = useReplyView(chat, turn, false)
    return null
  }
  return {
    show: (messages, turn) => act(() => root.render(createElement(Screen, { chat: { messages }, turn }))),
    wait: (time) => act(() => t.mock.timers.tick(time)),
    see: () => view,
  }
}

test('a reply that ended while the app was closed shows at once, without the dots', async (t) => {
  const { show, see } = await watched(t)
  await show([ask])
  await show([heard, answer])
  assert.equal(see().working, false)
  assert.deepEqual(see().rows, [heard, answer])
})

test('an instant reply to a message sent here plays the bow and the dots', async (t) => {
  const { show, wait, see } = await watched(t)
  await show([ask], { accepted: false, tail: [] })
  await show([heard, answer])
  assert.equal(see().beat, 'nod')
  await wait(410)
  assert.equal(see().beat, 'dots')
  await wait(500)
  assert.equal(see().working, false)
})
