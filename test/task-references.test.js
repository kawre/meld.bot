import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { markMentions, mayMention, splitMentions } from '../src/lib/taskReferences.ts'

const task = (number, chat) => ({ number, title: `Task ${number}`, program: 'T3 Code', state: 'done', chats: [chat] })
const known = { chat: 'c', references: [task(1, 'c'), task(12, 'c'), task(5, 'other')] }
const found = (text) => splitMentions(text, known).filter(({ number }) => number).map(({ text }) => text)

test('a number of a task is found alone and with its word', () => {
  assert.deepEqual(splitMentions('See zadanie #1, then (#12).', known), [
    { text: 'See ' }, { text: 'zadanie #1', number: 1 }, { text: ', then (' }, { text: '#12', number: 12 }, { text: ').' },
  ])
  assert.deepEqual(found('#1 W zadaniu #12 i Task #1.'), ['#1', 'zadaniu #12', 'Task #1'])
  assert.deepEqual(found('Tasks #1 and #12'), ['#1', '#12'])
})

test('other numbers are left alone', () => {
  for (const text of ['#2', '#123', '#1a', '#1.2', '##1', 'repo#1', 'a/b#1', 'PR #1', 'PR-ze #1', 'pull request #1', 'Issue: #1', '', 'plain']) assert.deepEqual(found(text), [], text)
})

test('a task from another chat needs its word', () => {
  assert.deepEqual(found('#5'), [])
  assert.deepEqual(found('task #5'), ['task #5'])
})

test('mentions are marked in text, but not in code and links', () => {
  const draw = (text) => renderToStaticMarkup(h(Markdown, { remarkPlugins: [remarkGfm], rehypePlugins: [[markMentions, known]] }, text))
  assert.equal(draw('**Task #1** is done'), '<p><strong><mark data-task="1">Task #1</mark></strong> is done</p>')
  assert.equal(draw('- #1'), '<ul>\n<li><mark data-task="1">#1</mark></li>\n</ul>')
  for (const text of ['`#1`', '```\n#1\n```', '[#1](https://example.com)']) assert.doesNotMatch(draw(text), /<mark/, text)
})

test('only a text with a number after # is looked through for tasks', () => {
  for (const text of ['## Heading', '# One\n\n1. two', 'C# and F#', '#tag', '']) assert.equal(mayMention(text), false, text)
  for (const text of ['#1', 'task #12.', '## Task #5']) assert.equal(mayMention(text), true, text)
})
