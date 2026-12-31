// Workflows through the real server, database, tool server and the device's mirror; only the model is made up.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createAdapters } from '../core/adapters.js'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { applyOps, problems } from '../core/flow.js'
import { createFlows } from '../core/flows.js'
import { readVerdict, RUN_LIMITS } from '../core/flow-run.js'
import { toCode } from '../core/flow-code.js'
import { createFlowTools } from '../core/flow-tools.js'
import { createHub } from '../core/hub.js'
import { ChatError } from '../core/ports.js'
import { createScheduler } from '../core/scheduler.js'
import { openAdapters } from '../server/adapters.js'
import { createApi } from '../server/api.js'
import { openMedia } from '../server/media.js'
import { createPipeline } from '../server/pipeline.js'
import { createSettings, plainVault } from '../server/settings.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'
import { fromServer, setLanguage } from '../src/i18n/index.ts'
import { openMirror } from '../src/lib/mirror.ts'

export const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
export async function until(ready, what = String(ready), tries = 1000) {
  for (let left = tries; !ready(); left--) {
    assert.ok(left > 0, `timed out waiting for: ${what}`)
    await pause()
  }
}
export const add = (id, more = {}) => ({ op: 'add', step: { id, kind: 'agent', title: id, text: `do ${id}`, x: 0, y: 0, ...more } })
export const link = (from, to, when) => ({ op: 'link', link: { from, to, ...(when && { when }) } })
export const taskOf = ({ messages }) => /The step is called "([^"]+)"/.exec(messages.at(-1).text)?.[1]

/** A server; `answer(request, use, signal)` is what the model does. */
const home = freshHome()

export function space(t) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-flows-'))
  const open = []
  t.after(async () => {
    for (const one of open.reverse()) one.close()
    await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  return function serve(answer = async (request) => `result of ${taskOf(request)}`, options = {}) {
    const store = openStore(folder)
    const media = openMedia({ folder, store, ...(options.maxBytes && { maxBytes: options.maxBytes }), ...(options.clock && { now: options.clock }) })
    const asks = createAsks()
    const tools = createTools()
    const calls = []
    const provider = {
      id: 'a', label: 'A', fields: [{ name: 'model', label: 'Model', type: 'select' }],
      async reply(request, { model }, signal) {
        calls.push({ ...request, model })
        const use = async (name, input) => {
          const response = await fetch(request.tools.url, {
            method: 'POST', headers: { 'content-type': 'application/json' }, signal,
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: name ? 'tools/call' : 'tools/list', params: { name, arguments: input } }),
          })
          const { result } = await response.json()
          return name ? `${result.isError ? 'ERROR ' : ''}${result.content[0].text}` : result.tools
        }
        return (async function* () {
          yield* [await answer(request, use, signal)].flat()
        })()
      },
    }
    const locked = { id: 'b', label: 'B', fields: [{ name: 'key', label: 'Key', type: 'secret', required: true }], reply: () => assert.fail() }
    const flows = createFlows({ store, chat: () => chat, pipeline: { ...createPipeline({ home }), ...(options.trusts && { sandboxed: true }) }, ...options })
    const schedules = createScheduler({ store, jobs: { workflow: flows.job }, ...(options.clock && { now: options.clock }) })
    const flowTools = createFlowTools({ flows: () => flows, hub: () => hub, store, schedules, status: () => chat.status(), reach: () => chat.reach(), ask: asks.ask, ...options })
    const links = openAdapters({ store, vault: plainVault, ...options })
    const adapters = createAdapters({ adapters: links, ask: asks.ask, hub: () => hub, store, media, ...options })
    const chat = createChat({ contained: options.contained, ask: asks.ask, providers: [provider, locked], tools, adapters, tokens: options.tokens, locked: options.locked, connected: options.connected, flows: flowTools, settings: createSettings({ store, providers: [provider, locked], vault: plainVault }) })
    const hub = createHub({ chat, store, asks, media, flows, flowTools, schedules, adapters })
    const api = createApi({ hub, chat, media, flows, schedules, adapters: links })
    const server = { adapters, links, media, schedules, store, asks, calls, flows, chat, hub, api, close: () => { adapters.close(); hub.close(); tools.close() } }
    open.push(server)
    const make = (ops, id = 'w', name = 'News', owner = 'meldbot') => {
      const { workflow } = hub.addWorkflow({ id, name, owner })
      return flows.write({ id, files: toCode(applyOps(workflow, ops)) }, 'user')
    }
    const states = (run = flows.runs.at(-1)) => Object.fromEntries(Object.entries(run.steps).map(([step, { state }]) => [step, state]))
    const ended = async (id) => {
      await until(() => flows.runs.find((run) => run.id === id)?.state !== 'working', `the end of the run ${id}`, 4000)
      return flows.runs.find((run) => run.id === id)
    }
    const say = async (text, { chat: id = 'c', agent, files } = {}) => {
      hub.send({ chat: id, agent, message: { id: text.replace(/\W/g, '-'), text, ...(files && { files }) } })
      await until(() => !hub.working && !hub.snapshot().turns[id])
      return hub.snapshot().chats.find((one) => one.id === id).messages.at(-1)
    }
    return { ...server, make, states, ended, say }
  }
}
export const post = async (api, name, body) => {
  const response = await api(new Request(`http://localhost/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  return { status: response.status, ...(await response.json()) }
}


export const isEditor = ({ place }) => place.agent === 'editor'

export const reply = (hub, asks, value, seen = []) => until(() => asks.list.length === 1).then(() => {
  seen.push(asks.list[0])
  hub.approve({ id: asks.list[0].id, answer: value })
})

export function devices(t, server) {
  const net = { api: server.api, slow: 0 }
  t.mock.method(globalThis, 'fetch', ((real) => async (url, init) => {
    if (String(url).startsWith('http://127.0.0.1')) return real(url, init)
    if (!net.api) throw new TypeError('no network')
    if (init?.method === 'POST' && net.slow) await pause(net.slow)
    return net.api(new Request(new URL(url, 'http://localhost'), init))
  })(globalThis.fetch))
  const open = []
  t.after(() => open.forEach((mirror) => mirror.close()))
  return {
    net,
    async device() {
      const mirror = await openMirror({ load: async () => ({}), save: () => {} })
      open.push(mirror)
      mirror.start()
      await until(() => mirror.read().online)
      return mirror
    },
  }
}

export function freshHome() {
  const home = mkdtempSync(path.join(os.tmpdir(), 'meldbot-flows-'))
  process.on('exit', () => rmSync(home, { recursive: true, force: true }))
  return home
}
