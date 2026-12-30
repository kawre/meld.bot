import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { setLanguage } from '../src/i18n/index.ts'
import { server } from '../src/i18n/pl.ts'
import { chatOf, describeDeed, foldAt, foldText, gather, isNews, plainDetail, unfolded } from '../src/lib/deeds.ts'
import { nameDeed } from '../src/lib/activity.ts'
import { plainAction, plainProblem } from '../src/lib/technical.ts'
import { replyView } from '../src/lib/useReplyView.ts'
import { createControl } from '../core/control.js'

afterEach(() => setLanguage('en'))

test('a raw error becomes a plain sentence, and its text is kept for the technical details', () => {
  const raw = {
    'Claude: API Error: 500 {"type":"error","error":{"type":"api_error"}}': 'Claude ran into a problem.',
    'ChatGPT: stream failed\n    at next (/app/index.js:3:1)': 'ChatGPT ran into a problem.',
    'TypeError: x is not a function': 'Something went wrong',
    'connect ECONNREFUSED 127.0.0.1:80': 'Something went wrong',
    "The script failed: KeyError: 'missing' (main.py, line 9)": 'The script did not work.',
    'The script failed (exit 7): boom': 'The script did not work.',
    'The script failed (exit 7).': 'The script did not work.',
  }
  for (const [technical, text] of Object.entries(raw)) assert.deepEqual(plainProblem(technical), { text, technical })
  setLanguage('pl')
  assert.equal(plainProblem('Claude: API Error: 500').text, 'Claude: wystąpił problem.')
})

test('an error written for people stays as it is', () => {
  for (const text of ["Claude: You've hit your limit · resets 5pm", 'ChatGPT: the reply was interrupted', 'ChatGPT stopped working. Try again.']) {
    assert.deepEqual(plainProblem(text), { text })
  }
  for (const text of Object.keys(server)) {
    if (!text.startsWith('The script failed')) assert.equal(plainProblem(text).technical, undefined, text)
  }
})

test('an action shows only the part of its detail that people can read', () => {
  const shown = (kind, detail) => plainDetail({ kind, detail })
  for (const kind of ['command', 'tool', 'read_run', 'try_step', 'from_a_newer_server']) assert.equal(shown(kind, 'rm -rf "$X" && ls'), '', kind)
  assert.equal(shown('search', 'weather: Kraków'), 'weather: Kraków')
  assert.equal(shown('browser', 'https://me:secret@www.example.com:8080/a?key=1'), 'example.com')
  assert.equal(shown('browser', 'button ref=e12'), '')
  assert.equal(shown('show_image', 'https://example.com/cat.png'), 'example.com')
  assert.equal(shown('show_image', 'cat.png'), 'cat.png')
  assert.equal(shown('files', '/srv/app/a.js, C:\\work\\b.js'), 'a.js, b.js')
  assert.equal(shown('token', 'GitHub: GET https://api.github.com/user'), 'GitHub')
  assert.equal(shown('app', 'gmail: GMAIL_SEND_EMAIL'), 'gmail: Send email')
  assert.equal(shown('app', 'gmail'), 'gmail')
})

test('the id of an action in an app reads as words', () => {
  assert.equal(plainAction('Google Calendar', 'GOOGLECALENDAR_FIND_EVENT'), 'Find event')
  assert.equal(plainAction('Google Calendar', 'GOOGLE_CALENDAR_FIND_EVENT'), 'Find event')
  assert.equal(plainAction('gmail', 'GMAIL'), 'Gmail')
})

test('finished actions fold into one line that says when something was not done', () => {
  const deed = (state) => ({ id: state, agent: 'meldbot', kind: 'command', detail: '', state, at: 1 })
  assert.equal(foldText([deed('done'), deed('failed'), deed('refused')]), 'Actions: 3 · not done: 2')
  assert.equal(foldText([deed('done'), deed('done'), deed('working')]), 'Earlier actions: 2')
})

test('the chat shows messages to agents and changes, and the technical steps only when asked to', () => {
  const deed = (kind) => ({ id: kind, agent: 'meldbot', kind, detail: '', state: 'done', at: 1 })
  const chat = { messages: [
    { id: 'q', role: 'user', text: 'Hi', delivery: 'received' },
    { id: 'd1', role: 'assistant', text: '', deeds: [deed('command'), deed('message_agent'), deed('from_a_newer_server')] },
    { id: 'd2', role: 'assistant', text: '', deeds: [deed('search')] },
    { id: 'd3', role: 'assistant', text: '', deeds: [deed('edit_agent')] },
    { id: 'a', role: 'assistant', text: 'Done' },
  ] }
  const kinds = (view) => view.rows.map(({ id, deeds }) => deeds?.map(({ kind }) => kind) ?? id)
  assert.deepEqual(kinds(replyView(chat)), ['q', ['message_agent', 'edit_agent'], 'a'])
  assert.deepEqual(kinds(replyView(chat, undefined, null, true)), ['q', ['command', 'message_agent', 'from_a_newer_server', 'search', 'edit_agent'], 'a'])
  assert.deepEqual(gather([chat.messages[2]], false), [])
  assert.deepEqual([foldAt([deed('edit_agent'), deed('message_agent')]), foldAt([deed('command'), deed('message_agent')])], [0, 2])
})

test('every change an agent can make in the app shows in the chat, with the names of agents', () => {
  const { tools } = createControl({ app: () => ({}), ask: async () => false }).open({ chat: 'c', agent: 'meldbot' })
  const { enum: actions } = tools.find(({ name }) => name === 'change_app').inputSchema.properties.action
  assert.ok(actions.length > 10)
  assert.deepEqual(actions.filter((kind) => !isNews({ kind })), [])
  const nameOf = (id) => ({ meldbot: 'Luna' })[id]
  const shown = (kind, detail) => plainDetail({ kind, detail }, nameOf)
  assert.equal(shown('message_agent', 'meldbot: Check this: now'), 'Luna: Check this: now')
  assert.equal(shown('message_agent', 'Luna: Hi'), 'Luna: Hi')
  assert.equal(shown('edit_agent', 'meldbot'), 'Luna')
  assert.equal(shown('remove_agent', 'agent-abc123'), '')
  assert.equal(shown('start_task', 'shop: Dark mode'), 'Dark mode')
  assert.equal(shown('request_workflow_edit', 'News: shorter'), 'News')
})

test('a row says which task or thread an action went to, and leads there once it worked', (t) => {
  t.after(() => setLanguage('en'))
  const references = [{ number: 7, title: 'Dark mode', state: 'working', kind: 't3code', chats: ['main'] }]
  const chats = [{ id: 'main', title: 'Old', main: true, messages: [] }, { id: 't-1', title: 'Travel', messages: [] }, { id: 't-2', title: 'Twice', messages: [] }, { id: 't-3', title: 'Twice', messages: [] }]
  const row = (kind, detail, more) => {
    const deed = { id: 'd', agent: 'meldbot', kind, detail, state: 'done', at: 1, ...more }
    const { task, program, subject, leads } = describeDeed(deed, { chat: 'main', references, about: chatOf(deed, chats) })
    return [nameDeed(deed), subject, leads, task?.number, program]
  }
  assert.deepEqual(row('message_task', '#7: Make it: darker'), ['Sent to a task', '#7 Dark mode', true, 7, 't3code'])
  assert.deepEqual(row('message_task', '#7: Darker', { state: 'failed' }), ['Writing to a task', '#7 Dark mode', false, 7, 't3code'])
  assert.deepEqual(row('stop_task', '#9'), ['Stopped a task', '#9', false, undefined, 't3code'])
  assert.deepEqual(row('start_task', 'shop: New logo', { state: 'working' }), ['Starting a task', 'New logo', false, undefined, 't3code'])
  assert.deepEqual(row('open_thread', 'Trip', { thread: 't-1' }), ['Created a thread', 'Travel', true, undefined, undefined])
  assert.deepEqual(row('from_a_newer_server', 'x', { thread: 't-1' }), ['Sent to a thread', 'Travel', true, undefined, undefined])
  assert.deepEqual(row('message_thread', 'Travel', { thread: 't-1' }).slice(0, 3), ['Sent to a thread', 'Travel', true])
  assert.deepEqual(row('message_thread', 't-1', { state: 'failed' }).slice(0, 3), ['Passing work to a thread', 'Travel', false])
  assert.deepEqual(row('set_thread', 't-1').slice(0, 3), ['Changed a thread', 'Travel', true])
  assert.deepEqual(row('archive_chat', 'gone-1234').slice(0, 3), ['Archived a thread', '', false])
  assert.deepEqual(row('archive_chat', 'Twice').slice(0, 3), ['Archived a thread', 'Twice', false])
  assert.deepEqual(row('tell_main_chat', '').slice(0, 3), ['Sent to the main chat', '', false])
  setLanguage('pl')
  assert.equal(row('message_task', '#7: Darker')[0], 'Wysłano do zadania')
})

test('a way to a thread stays in view and in order while other actions fold', () => {
  const deed = (id, more) => ({ id, agent: 'meldbot', kind: 'start_task', detail: '', state: 'done', at: 1, ...more })
  const deeds = [deed('1'), deed('2'), deed('t', { kind: 'open_thread', thread: 'x' }), deed('3'), deed('4')]
  assert.deepEqual(unfolded(deeds), { shown: deeds, text: undefined })
  const more = unfolded([...deeds, deed('5')])
  assert.deepEqual([more.shown.map(({ id }) => id), more.text], [['t'], 'Actions: 5'])
})
