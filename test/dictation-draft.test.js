import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liveDictation } from '../src/lib/liveDictation.ts'
import { addSpoken, dropSpoken, RATE, swapSpoken, toSamples } from '../src/lib/wav.ts'

test('words of a cancelled dictation leave the draft, and the rest of it stays', () => {
  assert.equal(dropSpoken(addSpoken('typed', 'spoken words'), 'spoken words'), 'typed')
  assert.equal(dropSpoken(addSpoken('typed\n', 'spoken'), 'spoken'), 'typed\n')
  assert.equal(dropSpoken('spoken', 'spoken'), '')
  assert.equal(dropSpoken('spoken and edited', 'spoken'), 'spoken and edited')
  assert.equal(dropSpoken('typed ', ''), 'typed ')
})

test('live words replace the ones shown before, and what the user typed stays', () => {
  let draft = 'typed'
  let before = ''
  for (const heard of ['Tomorrow', 'Tomorrow at ate', 'Tomorrow at eight']) {
    draft = swapSpoken(draft, before, heard)
    before = heard
  }
  assert.equal(draft, 'typed Tomorrow at eight')
  assert.equal(swapSpoken(`${draft} and more`, before, 'Tomorrow at nine.'), 'typed Tomorrow at nine. and more')
  assert.equal(swapSpoken(draft, before, ''), 'typed')
  assert.equal(swapSpoken('typed', '', ''), 'typed')
})

test('live words the user has corrected are left alone, and only new ones are added', () => {
  assert.equal(swapSpoken('Call Ann', 'Call An', 'Call An tomorrow'), 'Call Ann tomorrow')
  assert.equal(swapSpoken('auto to', 'to', 'two'), 'auto two')
  assert.equal(swapSpoken('auto', 'to', 'to'), 'auto')
  assert.equal(swapSpoken('Ring Ann', 'Call An', 'Call An tomorrow'), 'Ring Ann tomorrow')
  assert.equal(swapSpoken('Ring Ann', 'Call An', 'Call Anne'), 'Ring Ann')
  assert.equal(swapSpoken('Ring Ann', 'Call An', ''), 'Ring Ann')
})

const HEARD = [
  'Buy milk', 'Buy milk and bred', 'Buy milk and bread.', 'Buy milk and bread. Then col', 'Buy milk and bread. Then call and',
  'Buy milk and bread. Then call Ann', 'Buy milk and bread. Then call Ann at too', 'Buy milk and bread. Then call Ann at 2 pm.',
]
const FINAL = 'Buy milk and bread, then call Anna at 2 pm.'

function dictate(edits, last = FINAL) {
  let draft = 'Note:'
  let before = ''
  for (const [step, heard] of [...HEARD, last].entries()) {
    draft = swapSpoken(draft, before, heard)
    before = heard
    if (edits[step]) draft = edits[step](draft)
  }
  return draft
}

test('live words keep being corrected after the user edits the draft while speaking', () => {
  assert.equal(dictate({}), `Note: ${FINAL}`)
  assert.equal(dictate({ 2: (draft) => draft.replace('milk', 'oat milk') }), 'Note: Buy oat milk and bread, then call Anna at 2 pm.')
  assert.equal(dictate({ 2: (draft) => draft.replace('Buy ', '') }), 'Note: milk and bread, then call Anna at 2 pm.')
  assert.equal(dictate({ 2: (draft) => draft.replace('bread.', 'butter.') }), 'Note: Buy milk and butter. then call Anna at 2 pm.')
  assert.equal(dictate({ 5: (draft) => `${draft} please` }), `Note: ${FINAL} please`)
})

test('a draft cleared while speaking gets only the words spoken later', () => {
  assert.equal(dictate({ 2: () => '' }), 'then call Anna at 2 pm.')
  assert.equal(dictate({ 2: () => 'New note:' }), 'New note: then call Anna at 2 pm.')
  assert.equal(dictate({ 7: () => '' }), '')
  assert.equal(dictate({ 2: () => '' }, ''), '')
})

test('the final text may be shorter or longer than the live one without repeating edited words', () => {
  const edits = { 2: (draft) => draft.replace('Buy', 'Get') }
  assert.equal(dictate(edits, 'Milk and bread, then call Anna.'), 'Note: Get Milk and bread, then call Anna.')
  assert.equal(dictate(edits, 'So, buy milk and bread, then call Anna at 2 pm. Thanks.'), 'Note: Get milk and bread, then call Anna at 2 pm. Thanks.')
})

test('sound of any device becomes 16 kHz samples without gaps between pieces', () => {
  for (const rate of [RATE, 44_100, 48_000]) {
    const convert = toSamples(rate)
    const all = []
    for (let piece = 0; piece < rate / 100; piece++) all.push(...convert(new Float32Array(100).fill(0.5)))
    assert.ok(Math.abs(all.length - RATE) <= 1, `${rate}: ${all.length}`)
    assert.ok(all.every((sample) => Math.abs(sample - 16_384) <= 1))
  }
  assert.deepEqual([...toSamples(RATE, 2)(new Int16Array([1, 9, 2, 9, 3, 9]))], [1, 2, 3])
  assert.deepEqual([...toSamples(RATE)(new Float32Array([2, -2]))], [32_767, -32_768])
})

const second = () => new Int16Array(RATE).fill(7)
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

function service(answer) {
  const seen = []
  const texts = []
  let made = 0
  const live = liveDictation({
    newId: () => `dictation-${++made}`,
    onText: (text) => texts.push(text),
    send: async (chunk) => {
      seen.push(chunk)
      return chunk.end ? { live: true, text: '' } : answer(chunk)
    },
  })
  return { live, seen, texts }
}

test('live sound goes out one piece at a time, in order, and the session is closed', async () => {
  let answer
  const { live, seen, texts } = service(() => new Promise((resolve) => { answer = resolve }))
  live.push(new Int16Array(100))
  assert.equal(seen.length, 0)
  live.push(second())
  live.push(second())
  live.push(second())
  assert.equal(seen.length, 1)
  answer({ live: true, text: 'One' })
  await settle()
  assert.equal(seen.length, 2)
  assert.equal(Buffer.from(seen[1].data, 'base64').length, 4 * RATE)
  answer({ live: true, text: 'One two' })
  await settle()
  live.stop()
  live.push(second())
  await settle()
  assert.deepEqual(texts, ['One', 'One two'])
  assert.deepEqual(seen.map(({ seq, end }) => [seq, Boolean(end)]), [[0, false], [1, false], [2, true]])
})

test('words that arrive after the end never reach the draft', async () => {
  let answer
  const { live, seen, texts } = service(() => new Promise((resolve) => { answer = resolve }))
  live.push(second())
  live.stop()
  answer({ live: true, text: 'late' })
  await settle()
  assert.deepEqual(texts, [])
  assert.equal(seen.at(-1).end, true)
})

test('a model without live text, or a broken service, is asked only once', async () => {
  for (const answer of [() => ({ live: false }), () => { throw new Error('offline') }]) {
    const { live, seen, texts } = service(answer)
    live.push(second())
    await settle()
    live.push(second())
    live.stop()
    await settle()
    assert.equal(seen.length, 1)
    assert.deepEqual(texts, [])
  }
})

test('live words go on after one late or lost piece, without losing its sound', async () => {
  for (const failure of [() => ({ live: false }), () => { throw new Error('offline') }]) {
    const answers = [() => ({ live: true, text: 'One' }), failure, failure, () => ({ live: true, text: 'two' }), () => ({ live: true, text: 'two three' })]
    const { live, seen, texts } = service(() => answers.shift()())
    for (let pushed = 0; pushed < 7; pushed++) {
      live.push(second())
      await settle()
    }
    live.stop()
    await settle()
    assert.deepEqual(texts, ['One', 'One two', 'One two three'])
    assert.deepEqual(seen.map(({ id, seq, data, end }) => [id, seq, end ? 'end' : Buffer.from(data, 'base64').length / 2 / RATE]), [
      ['dictation-1', 0, 1], ['dictation-1', 1, 1], ['dictation-1', 2, 'end'],
      ['dictation-2', 0, 3], ['dictation-2', 1, 'end'],
      ['dictation-3', 0, 5], ['dictation-3', 1, 1], ['dictation-3', 2, 'end'],
    ])
  }
})

test('a long break keeps only the newest sound for the live words', async () => {
  const answers = [() => ({ live: true, text: 'One' }), () => new Promise((resolve) => setTimeout(resolve, 20, { live: false }))]
  const { live, seen } = service(() => (answers.shift() ?? (() => ({ live: true, text: 'later' })))())
  live.push(second())
  await settle()
  for (let pushed = 0; pushed < 40; pushed++) live.push(second())
  await new Promise((resolve) => setTimeout(resolve, 40))
  live.push(second())
  live.push(second())
  await settle()
  assert.equal(Buffer.from(seen.at(-1).data, 'base64').length / 2 / RATE, 20)
})
