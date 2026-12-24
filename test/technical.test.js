import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { setLanguage } from '../src/i18n/index.ts'
import { server } from '../src/i18n/pl.ts'
import { foldText, plainDetail } from '../src/lib/deeds.ts'
import { plainAction, plainProblem } from '../src/lib/technical.ts'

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
  const deed = (state) => ({ id: state, agent: 'byte', kind: 'command', detail: '', state, at: 1 })
  assert.equal(foldText([deed('done'), deed('failed'), deed('refused')]), 'Actions: 3 · not done: 2')
  assert.equal(foldText([deed('done'), deed('done'), deed('working')]), 'Earlier actions: 2')
})
