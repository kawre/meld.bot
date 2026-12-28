// Search in titles and messages of the chats a device has.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findChats } from '../src/lib/search.ts'

const chat = (id, title, updatedAt, ...texts) => ({ id, title, updatedAt, messages: texts.map((text, index) => ({ id: `${id}${index}`, role: index % 2 ? 'assistant' : 'user', text })) })
const ids = (chats, query) => findChats(chats, query).map(({ chat }) => chat.id)

test('an empty query lists all chats, newest first, and leaves the given list alone', () => {
  const chats = [chat('a', 'A', 1), chat('b', 'B', 3, 'x'), chat('c', 'C', 2)]
  assert.deepEqual(findChats(chats, '  '), [{ chat: chats[1] }, { chat: chats[2] }, { chat: chats[0] }])
  assert.deepEqual(chats.map(({ id }) => id), ['a', 'b', 'c'])
})

test('accents and letter case do not matter in either direction, the Polish crossed l included', () => {
  const chats = [chat('a', 'x', 1, 'Za\u017c\u00f3\u0142\u0107 g\u0119\u015bl\u0105 ja\u017a\u0144'), chat('b', 'x', 2, 'Cafe in LODZ')]
  for (const query of ['zazolc GESLA jazn', 'ZA\u017b\u00d3\u0141\u0106']) assert.deepEqual(ids(chats, query), ['a'], query)
  for (const query of ['caf\u00e9', '\u0142\u00f3d\u017a']) assert.deepEqual(ids(chats, query), ['b'], query)
})

test('letters stored as a base and an accent are found too', () => {
  const [found] = findChats([chat('a', 'x', 1, 'cafe\u0301 noir')], 'caf\u00e9')
  assert.deepEqual(found.snippet, ['', 'caf\u00e9', ' noir'])
})

test('a fragment never starts or ends with half an emoji', () => {
  const [found] = findChats([chat('a', 'x', 1, `\u{1F600}${'x'.repeat(39)}needle${'y'.repeat(159)}\u{1F600}`)], 'needle')
  assert.ok(found.snippet.every((part) => part.isWellFormed()))
})

test('all words must be in one message or all in the title', () => {
  const chats = [
    chat('split', 'x', 4, 'apples', 'pears'),
    chat('half', 'apples', 3, 'pears'),
    chat('one', 'x', 2, 'pears, then apples'),
    chat('title', 'Pears and apples', 1, 'nothing'),
  ]
  const found = findChats(chats, 'apples pears')
  assert.deepEqual(found.map(({ chat }) => chat.id), ['one', 'title'])
  assert.equal(found[1].message, undefined, 'found in the title only')
  assert.equal(found[1].snippet, undefined)
})

test('the latest message with the words is returned with its id', () => {
  const [found] = findChats([chat('a', 'menu', 1, 'menu for Monday', 'ok', 'menu for Friday', 'ok')], 'menu')
  assert.equal(found.message.id, 'a2')
  assert.equal(found.snippet.join(''), 'menu for Friday')
})

test('the middle of the fragment is the original text of the hit, also after accented letters and emoji', () => {
  const text = 'Za\u017c\u00f3\u0142\u0107 \u{1F600}\u{1F44D} e\u00e9 then \u0141\u00d3D\u0179 Fabryczna and more'
  const [found] = findChats([chat('a', 'x', 1, text)], 'lodz fabryczna')
  assert.deepEqual(found.snippet, ['Za\u017c\u00f3\u0142\u0107 \u{1F600}\u{1F44D} e\u00e9 then ', '\u0141\u00d3D\u0179 Fabryczna', ' and more'])
  // Words apart from each other: the first one is marked.
  assert.equal(findChats([chat('a', 'x', 1, text)], 'fabryczna zazolc')[0].snippet[1], 'Fabryczna')
})

test('Markdown marks and line breaks are cleaned around the hit', () => {
  const [found] = findChats([chat('a', 'x', 1, '## Plan\n\n> **Buy** `milk` | ~~bread~~\n* eggs')], 'milk')
  assert.deepEqual(found.snippet, [' Plan Buy ', 'milk', ' bread eggs'])
})

test('a long message is cut on both sides of the hit', () => {
  const [found] = findChats([chat('a', 'x', 1, `${'a'.repeat(100)} needle ${'b'.repeat(500)}`)], 'needle')
  const [before, hit, after] = found.snippet
  assert.equal(before, `\u2026${'a'.repeat(39)} `)
  assert.equal(hit, 'needle')
  assert.equal(after, ` ${'b'.repeat(159)}`)
})

test('repeated queries reuse folded text safely and reflect message text changes', () => {
  const one = chat('a', 'Alpha', 1, 'Plain ASCII Message', 'Za\u017c\u00f3\u0142\u0107')
  assert.equal(findChats([one], 'ascii')[0].snippet[1], 'ASCII')
  assert.equal(findChats([one], 'zazolc')[0].snippet[1], 'Za\u017c\u00f3\u0142\u0107')
  one.messages[0].text = 'Updated ASCII Content'
  assert.equal(findChats([one], 'updated')[0].snippet[1], 'Updated')
})
