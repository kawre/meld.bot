import assert from 'node:assert/strict'
import { test } from 'node:test'
import { follow, lineOf, unopened } from '../src/lib/reading.ts'
import { replyView } from '../src/lib/useReplyView.ts'

const user = (id, more) => ({ id, role: 'user', text: id, ...more })
const agent = (id, text = id) => ({ id, role: 'assistant', text })

function device(chats, turns = {}) {
  const now = { chat: null, present: true, online: true, chats, turns }
  let reading = unopened
  const see = (change = {}) => {
    Object.assign(now, change)
    reading = follow(reading, now)
    assert.equal(follow(reading, now), reading)
    return lineOf(reading, now.chats.find(({ id }) => id === now.chat), now.turns[now.chat])
  }
  return { see }
}
const talk = (messages, more) => ({ id: 'c', title: 'c', updatedAt: 0, messages, ...more })
const other = { id: 'd', title: 'd', updatedAt: 0, messages: [] }

test('an unread chat opens with the line, which stays after the server marks it as read', () => {
  const messages = [user('q'), agent('a'), agent('b')]
  const { see } = device([talk(messages, { unread: true, unreadFrom: 'a' }), other])
  assert.equal(see({ chat: 'c' }), 'a')
  assert.equal(see({ chats: [talk(messages), other] }), 'a')
  assert.equal(see({ chat: 'd' }), undefined)
  assert.equal(see({ chat: 'c' }), undefined)
})

test('a reply watched live gets no line, also when it ends', () => {
  const { see } = device([talk([user('q')])], { c: { accepted: true, tail: [] } })
  see({ chat: 'c' })
  assert.equal(see({ turns: { c: { accepted: true, tail: [agent('a')] } } }), undefined)
  assert.equal(see({ chats: [talk([user('q'), agent('a')], { unread: true, unreadFrom: 'a' })], turns: {} }), undefined)
})

test('after looking away the line starts at what was not seen yet', () => {
  const turn = (...tail) => ({ turns: { c: { accepted: true, tail } } })
  const { see } = device([talk([user('q')])], turn(agent('a')).turns)
  see({ chat: 'c' })
  assert.equal(see({ present: false }), undefined)
  assert.equal(see(turn(agent('a'), agent('b'))), 'b')
  assert.equal(see(turn(agent('a'), agent('b'), agent('e'))), 'b')
  const done = [user('q'), agent('a'), agent('b'), agent('e')]
  assert.equal(see({ chats: [talk(done, { unread: true, unreadFrom: 'a' })], turns: {} }), 'b')
  assert.equal(see({ present: true }), 'b')
  assert.equal(see({ chats: [talk(done)] }), 'b')
  assert.equal(see({ present: false }), 'b')
  assert.equal(see({ present: true }), 'b')
})

test('a message cut off by looking away counts as new once it has grown', () => {
  const { see } = device([talk([user('q')])], { c: { accepted: true, tail: [agent('a', 'One')] } })
  see({ chat: 'c' })
  see({ present: false })
  assert.equal(see({ turns: { c: { accepted: true, tail: [agent('a', 'One two')] } } }), 'a')
})

test('a short break in the connection does not draw a line over a message being watched', () => {
  const { see } = device([talk([user('q')])], { c: { accepted: true, tail: [agent('a', 'One')] } })
  see({ chat: 'c' })
  see({ online: false })
  const grown = { c: { accepted: true, tail: [agent('a', 'One two')] } }
  assert.equal(see({ online: true, turns: grown }), undefined)
})

test('a phone back from sleep keeps its place, although the old connection seems alive for a moment', () => {
  const { see } = device([talk([user('q')])], { c: { accepted: true, tail: [agent('a', 'One')] } })
  see({ chat: 'c' })
  see({ present: false })
  see({ present: true })
  see({ online: false })
  assert.equal(see({ online: true, chats: [talk([user('q'), agent('a', 'One two')], { unread: true, unreadFrom: 'a' })], turns: {} }), 'a')
})

test('what was read on another device is not new here', () => {
  const { see } = device([talk([user('q')])])
  see({ chat: 'c' })
  see({ present: false })
  const messages = [user('q'), agent('a')]
  assert.equal(see({ chats: [talk(messages, { unread: true, unreadFrom: 'a' })] }), 'a')
  assert.equal(see({ chats: [talk(messages)] }), undefined)
  assert.equal(see({ present: true }), undefined)
})

test('writing removes the line, and news from the app does not', () => {
  const unread = talk([user('q'), agent('a')], { unread: true, unreadFrom: 'a' })
  const { see } = device([unread])
  assert.equal(see({ chat: 'c' }), 'a')
  assert.equal(see({ chats: [talk([...unread.messages, user('n', { by: 'background' })])] }), 'a')
  assert.equal(see({ chats: [talk([...unread.messages, user('q2')])] }), undefined)
})

test('a chat from an older server gets a line only where this device left off', () => {
  const messages = [user('q'), agent('a'), agent('b')]
  assert.equal(device([talk(messages, { unread: true })]).see({ chat: 'c' }), undefined)
  const { see } = device([talk(messages.slice(0, 2)), other])
  see({ chat: 'c' })
  see({ chat: 'd' })
  assert.equal(see({ chat: 'c', chats: [talk(messages, { unread: true }), other] }), 'b')
})

test('the line stands above the first visible row of the new part', () => {
  const deed = (id, kind) => ({ id, role: 'assistant', text: '', deeds: [{ id, kind, state: 'done', detail: '' }] })
  const chat = { messages: [user('q'), deed('one', 'agent'), deed('two', 'agent'), deed('three', 'command'), agent('a')] }
  const fresh = (line) => replyView(chat, undefined, null, false, line).fresh
  assert.equal(fresh('one'), 'one')
  assert.equal(fresh('two'), 'a')
  assert.equal(fresh('three'), 'a')
  assert.equal(fresh('gone'), undefined)
  assert.equal(fresh(undefined), undefined)
})
