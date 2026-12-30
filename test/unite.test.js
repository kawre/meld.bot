// Moving what several agents had to the only one: nothing may be lost, and nothing may be moved twice.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { MAX_NOTES } from '../core/skills.js'
import { createUnion, uniteSettings, uniteSkills } from '../core/unite.js'
import { openShelf } from '../server/files.js'
import { openStore } from '../server/store.js'

const skill = (id, name, text = name) => ({ id, name, about: 'x', text })
const counter = (start = 0) => () => `n${++start}`
const custom = { name: 'Spark', role: 'Learning', shape: 'ghost', color: '#ffffff' }
const job = { provider: 'a', model: 'm' }

test('the same skill is kept once, and different ones with one name stay side by side', () => {
  const all = uniteSkills([
    { owner: 'Meld Bot', skills: [skill('a', 'Menu')] },
    { owner: 'Byte', skills: [skill('a', 'menu', 'Other'), skill('b', 'Menu')] },
    { owner: 'Byte', skills: [skill('c', 'MENU', 'Third')] },
    { owner: 'Luna' },
  ], counter())
  assert.deepEqual(all.map(({ id, text }) => [id, text]), [['a', 'Menu'], ['n1', 'Other'], ['c', 'Third']])
  assert.equal(all[1].name, 'menu (Byte)')
  assert.equal(new Set(all.map(({ name }) => name.toLowerCase())).size, 3)
})

test('instructions join into one, and those of a former agent become a skill for its matters', () => {
  const settings = {
    shared: { notes: 'Be brief.', skills: [skill('a', 'Menu')] },
    agents: { meldbot: { ...job, notes: 'Speak Polish.' }, byte: { ...job, notes: 'Use tabs.', skills: [skill('b', 'Review')] }, 'agent-spark': { ...job, custom, notes: 'Ask me words.' }, editor: { ...job, skills: [skill('e', 'Flows')] } },
  }
  const { notes, skills } = uniteSettings(settings, counter())
  assert.equal(notes, 'Be brief.\n\nSpeak Polish.')
  assert.deepEqual(skills.map(({ name, text }) => [name, text]).sort(), [['Byte', 'Use tabs.'], ['Flows', 'Flows'], ['Menu', 'Menu'], ['Review', 'Review'], ['Spark', 'Ask me words.']])
  assert.match(skills.find(({ name }) => name === 'Spark').about, /Learning/)
  const long = uniteSettings({ shared: { notes: 'x'.repeat(MAX_NOTES) }, agents: { meldbot: { ...job, notes: 'Mine' } } }, counter())
  assert.deepEqual([long.notes.length, long.skills.map(({ text }) => text)], [MAX_NOTES, ['Mine']], 'what does not fit is kept as a skill')
  assert.deepEqual(uniteSettings({}, counter()), { notes: '', skills: [] })
})

function stage(t) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-unite-'))
  const store = openStore(folder)
  const kept = new Map()
  const vault = { kind: 'system', seal: (text) => (kept.set(`s${kept.size}`, text), `s${kept.size - 1}`), open: (sealed) => kept.get(sealed) }
  const shelf = openShelf({ folder, store, vault })
  t.after(() => {
    store.close()
    rmSync(folder, { recursive: true, force: true })
  })
  let saved = { values: { a: { key: 'k' } }, shared: { notes: 'Be brief.', rev: 2 }, agents: { meldbot: job, byte: { ...job, notes: 'Use tabs.' }, 'agent-spark': { ...job, custom } } }
  const settings = { load: () => saved, save: (next) => void (saved = next) }
  const learned = []
  const memory = { learn: async (text) => (learned.push(text), true) }
  const calls = []
  const held = [{ id: 't1', name: 'KEY', about: 'x', hosts: ['a.b'], reveal: false, agents: ['byte'] }, { id: 't2', name: 'OFF', hosts: [], agents: [] }, { id: 't3', name: 'OWN', hosts: [], agents: ['meldbot', 'luna'] }]
  const tokens = { up: true, show: async () => (tokens.up ? { state: 'on', rev: 4, tokens: held } : { state: 'sealed' }), save: async (body) => (calls.push(['token', body.id, body.agents, body.rev]), { rev: body.rev + 1 }) }
  const apps = { show: async () => ({ state: 'on', apps: [{ id: 'mail', agents: ['luna'] }, { id: 'none', agents: [] }] }), allow: async (body) => void calls.push(['app', body.app, body.agent, body.on]) }
  const adapters = { show: () => ({ adapters: [{ id: 't3', agents: ['byte'] }, { id: 'off', agents: [] }] }), save: async (body) => void calls.push(['adapter', body.id, body.agent, body.on]) }
  const put = (agent, id, name, text) => shelf.put(agent, { id, name, kind: 'text', type: 'text/plain', size: text.length, by: 'user', at: 1 }, Buffer.from(text))
  const texts = () => Object.fromEntries(shelf.list('meldbot').map(({ id, name }) => [name, Buffer.from(shelf.read('meldbot', id)).toString()]))
  const union = (more) => createUnion({ store, settings, shelf, memory, tokens, apps, adapters, pause: 10, ...more })
  return { store, settings, shelf, put, texts, learned, calls, tokens, memory, union }
}
const id = (letter) => letter.repeat(32)

test('settings, files, memory, tokens, apps and adapters of former agents go to the only one, once', async (t) => {
  const { settings, shelf, put, texts, learned, calls, union } = stage(t)
  put('meldbot', id('a'), 'plan.txt', 'mine')
  put('byte', id('b'), 'plan.txt', 'byte')
  put('byte', id('c'), '.memory.md', 'Likes tabs.')
  put('agent-spark', id('d'), 'PLAN.txt', 'spark')
  await union().begin()

  assert.deepEqual([settings.load().values, settings.load().shared.notes, settings.load().shared.rev, settings.load().shared.skills.map(({ text }) => text)], [{ a: { key: 'k' } }, 'Be brief.', 3, ['Use tabs.']])
  assert.ok(settings.load().agents.byte, 'the originals stay')
  assert.deepEqual(texts(), { 'plan.txt': 'mine', 'plan (Byte).txt': 'byte', 'Memory of Byte.md': 'Likes tabs.', 'PLAN (Spark).txt': 'spark' })
  assert.equal(shelf.list('byte').length, 2)
  assert.deepEqual(learned, ['Likes tabs.'])
  assert.deepEqual(calls.toSorted(), [['adapter', 't3', 'meldbot', true], ['app', 'mail', 'meldbot', true], ['token', 't1', ['meldbot', 'byte'], 4]])

  const before = structuredClone(settings.load())
  await union().begin()
  assert.deepEqual([settings.load(), learned.length, calls.length, Object.keys(texts()).length], [before, 1, 3, 4])
})

test('a part that fails is tried again, and the others do not wait for it', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { put, learned, calls, tokens, memory, union, store } = stage(t)
  put('byte', id('c'), '.memory.md', 'Likes tabs.')
  tokens.up = false
  const { learn } = memory
  let refusals = 2
  memory.learn = async (text) => {
    if (refusals-- > 0) throw new Error('No model.')
    return learn(text)
  }
  const one = union()
  t.after(() => one.close())
  await one.begin()
  assert.deepEqual([calls.map(([kind]) => kind).sort(), learned], [['adapter', 'app'], []])
  tokens.up = true
  for (let left = 200; learned.length === 0 || calls.length < 3; left--) {
    assert.ok(left > 0)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.deepEqual([learned, calls.map(([kind]) => kind).sort()], [['Likes tabs.'], ['adapter', 'app', 'token']])
  assert.deepEqual(store.readDoc('united'), { settings: true, files: ['byte'], memory: ['byte'], tokens: true, apps: true, adapters: true })
})
