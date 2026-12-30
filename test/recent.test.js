import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PAGE, startOf, useRecent, useThreadWindow } from '../src/lib/useRecent.ts'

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

test('old search hits stay bounded across paging, another search and a return to live messages', () => {
  const rows = chat(100_000)
  const windows = []
  const [early, first] = [{ id: 'm100' }, { id: 'm2' }]
  function Thread() {
    const goal = windows.length < 4 ? early : first
    const { start, end, showOlder, showNewer, showLatest } = useThreadWindow(rows, goal, 'm50000')
    windows.push([start, end])
    const action = [showOlder, showOlder, showNewer, showNewer, showLatest][windows.length - 1]
    action?.()
    return null
  }
  renderToStaticMarkup(createElement(Thread))
  assert.deepEqual(windows, [[80, 120], [40, 120], [0, 80], [40, 120], [0, 40], [99960, 100000]])
})

test('paging uses filtered message IDs and keeps the overlap through the last partial page', () => {
  const rows = chat(210).filter((_, i) => i % 2)
  const windows = []
  const goal = { id: 'm1' }
  function Thread() {
    const { start, end, showNewer } = useThreadWindow(rows, goal)
    windows.push([rows[start].id, rows[end - 1].id])
    if (end < rows.length) showNewer()
    return null
  }
  renderToStaticMarkup(createElement(Thread))
  assert.deepEqual(windows, [['m1', 'm79'], ['m1', 'm159'], ['m81', 'm209']])
})

test('a missing search hit falls back to unread context or the latest page', () => {
  const rows = chat(1000)
  const goal = { id: 'gone' }
  function Thread({ fresh }) {
    const { start, end } = useThreadWindow(rows, goal, fresh)
    return `${start}-${end}`
  }
  assert.equal(renderToStaticMarkup(createElement(Thread)), '960-1000')
  assert.equal(renderToStaticMarkup(createElement(Thread, { fresh: 'm100' })), '80-120')
})

test('going to a message already on the page keeps the page, and going there again brings it back', () => {
  const rows = chat(1000)
  const near = { id: 'm970' }
  const goals = [undefined, { id: 'm990' }, near, near, { id: 'm961' }, { id: 'm100' }, { id: 'm970' }]
  const windows = []
  function Thread() {
    const { start, end } = useThreadWindow(rows, goals[Math.min(windows.length, goals.length - 1)])
    windows.push([start, end])
    const [, next] = useState(0)
    if (windows.length < goals.length) next(windows.length)
    return null
  }
  renderToStaticMarkup(createElement(Thread))
  assert.deepEqual(windows.slice(0, 7), [[960, 1000], [960, 1000], [950, 1000], [950, 1000], [941, 1000], [80, 120], [950, 990]])
})
