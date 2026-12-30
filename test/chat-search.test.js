import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as runtime from 'react/jsx-runtime'
import { transformWithOxc } from 'vite'
import { findChats } from '../src/lib/search.ts'
import { nameOf } from '../src/lib/threads.ts'

/** Runs the component without a page. Like React, it gives a deferred value one drawing late. */
async function open(props) {
  const file = new URL('../src/components/ChatSearch.tsx', import.meta.url)
  const { code } = await transformWithOxc(readFileSync(file, 'utf8'), 'ChatSearch.tsx', { jsx: { runtime: 'automatic', development: false } })
  const cells = []
  let at = 0
  const cell = (first) => (cells[at++] ??= { value: first() })
  const hooks = {
    useMemo: (work) => work(),
    useRef: (value) => cell(() => ({ current: value })).value,
    useState(first) {
      const own = cell(() => first)
      return [own.value, (next) => void (own.value = typeof next === 'function' ? next(own.value) : next)]
    },
    useDeferredValue(value) {
      const own = cell(() => value)
      const before = own.value
      own.value = value
      return before
    },
  }
  const parts = new Proxy({}, { get: (_, name) => name })
  const modules = { react: hooks, 'react/jsx-runtime': runtime, '../lib/search': { findChats }, '../lib/threads': { nameOf }, '../i18n': { t: (text) => text, locale: () => 'en' }, '../lib/technical': { plainProblem: (text) => ({ text }) } }
  const body = code
    .replace(/^import \{(.*?)\} from ["'](.*?)["'];?$/gm, (_, names, from) => `const {${names.replaceAll(' as ', ': ')}} = use(${JSON.stringify(from)})`)
    .replace('export function ChatSearch', 'return function ChatSearch')
  const ChatSearch = new Function('use', body)((from) => modules[from] ?? parts)
  const fieldIn = (node) => (node?.type === 'Field' ? node : [node?.props?.children].flat(9).filter(Boolean).map(fieldIn).find(Boolean))
  return () => {
    at = 0
    return fieldIn(ChatSearch(props)).props
  }
}

test('Enter opens what matches the words typed so far, also right after typing', async () => {
  const opened = []
  const chat = (id, updatedAt, text) => ({ id, title: id, updatedAt, messages: [{ id: `${id}-1`, role: 'user', text }] })
  const draw = await open({
    chats: [chat('newest', 3, 'nothing here'), chat('wanted', 2, 'a needle'), chat('oldest', 1, 'another needle')],
    busy: [], onOpen: (...given) => opened.push(given), onRemove() {}, onRestore() {}, onClose() {},
  })
  draw().onChange({ target: { value: 'needle' } })
  draw().onKeyDown({ key: 'Enter' })
  assert.deepEqual(opened, [['wanted', 'wanted-1']])
})
