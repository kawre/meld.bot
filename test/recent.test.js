import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PAGE, startOf, useRecent } from '../src/lib/useRecent.ts'

const chat = (count) => Array.from({ length: count }, (_, index) => ({ id: `m${index}` }))

test('a short chat shows whole, and a long one only its end', () => {
  assert.equal(startOf([]), 0)
  assert.equal(startOf(chat(PAGE)), 0)
  assert.equal(startOf(chat(500)), 500 - PAGE)
})

test('new messages do not take away the ones already shown', () => {
  assert.equal(startOf(chat(520), 'm460'), 460)
  assert.equal(startOf(chat(5), 'm0'), 0)
})

test('a found message and the line of new ones are always shown, with what was before them', () => {
  assert.equal(startOf(chat(500), 'm460', ['m100', undefined]), 100 - PAGE / 2)
  assert.equal(startOf(chat(500), undefined, [undefined, 'm3']), 0)
  assert.equal(startOf(chat(500), 'm460', ['m490', 'gone']), 460)
})

test('when the first shown message disappears, the end of the chat stays', () => {
  assert.equal(startOf(chat(500), 'gone'), 500 - PAGE)
})

test('older messages come a page at a time, down to the first one', () => {
  const rows = chat(PAGE * 2 + 10)
  const starts = []
  function Thread() {
    const { start, showOlder } = useRecent(rows)
    if (starts.at(-1) !== start) starts.push(start)
    if (start > 0) showOlder()
    return createElement('p', null, rows[start].id)
  }
  assert.equal(renderToStaticMarkup(createElement(Thread)), '<p>m0</p>')
  assert.deepEqual(starts, [PAGE + 10, 10, 0])
})
