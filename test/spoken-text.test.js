import assert from 'node:assert/strict'
import { test } from 'node:test'
import { markSpoken, splitSpoken } from '../src/lib/spokenText.ts'

const shown = (text, spans) => splitSpoken(text, spans).map((piece) => (piece.spoken ? `[${piece.text}]` : piece.text)).join('')

function draft() {
  let text = ''
  let spans = []
  return (next, spoken = false) => {
    spans = markSpoken(spans, text, next, spoken)
    text = next
    return shown(text, spans)
  }
}

test('dictated words are told apart from typed ones', () => {
  const write = draft()
  assert.equal(write('Note:'), 'Note:')
  assert.equal(write('Note: buy', true), 'Note:[ buy]')
  assert.equal(write('Note: buy some milk', true), 'Note:[ buy some milk]')
  assert.equal(write('Note: Buy some milk.', true), 'Note:[ Buy some milk.]')
  assert.equal(write('Note: Buy some milk. Thanks'), 'Note:[ Buy some milk.] Thanks')
})

test('a correction made by hand looks typed and the rest stays dictated', () => {
  const write = draft()
  write('buy some milk', true)
  assert.equal(write('buy oat milk'), '[buy ]oat[ milk]')
  assert.equal(write('Please buy oat milk'), 'Please [buy ]oat[ milk]')
  assert.equal(write('Please buy oat milk now', true), 'Please [buy ]oat[ milk now]')
})

test('removing the text removes its marks', () => {
  const write = draft()
  write('typed')
  write('typed and spoken', true)
  assert.equal(write('typed'), 'typed')
  assert.equal(write(''), '')
  assert.deepEqual(markSpoken([[0, 4]], 'word', '', false), [])
  assert.equal(write('new'), 'new')
})

test('two dictations around typed words keep their own marks', () => {
  const write = draft()
  write('one', true)
  write('one two ')
  assert.equal(write('one two three', true), '[one] two [three]')
})
