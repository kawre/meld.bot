// The desktop app's server list, with Electron replaced by a stand-in.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const electron = (globalThis.electronStandIn = { app: {}, net: {}, ipcMain: { handle: (_name, handler) => (electron.call = handler) } })
registerHooks({
  resolve: (name, context, next) => (name === 'electron' ? { url: 'stand-in:electron', shortCircuit: true } : next(name, context)),
  load: (url, context, next) =>
    url === 'stand-in:electron'
      ? { format: 'module', shortCircuit: true, source: 'export const { app, net, ipcMain } = globalThis.electronStandIn; export class BrowserWindow {}' }
      : next(url, context),
})

const HOME = { id: 'home', name: 'vps-7', url: 'https://home.example.com' }
const WORK = { id: 'work', name: 'work.example.com', url: 'https://work.example.com' }

async function desktop(t, saved) {
  const folder = mkdtempSync(path.join(tmpdir(), 'meldbot-servers-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  electron.app.getPath = () => folder
  const { userFile } = await import('../electron/files.js')
  const file = userFile('servers.json')
  writeFileSync(file, JSON.stringify(saved))
  const { createServers } = await import('../electron/servers.js')
  const opened = []
  const removed = []
  const start = () => createServers({
    look: () => ({}),
    onPick: (server) => {
      opened.push(server.name)
      return new EventEmitter()
    },
    onRemove: (id) => void removed.push(id),
  })
  const call = (name, value, host = 'servers') => electron.call({ senderFrame: { url: `app://${host}/` } }, name, value)
  return { servers: start(), start, call, opened, removed, read: () => JSON.parse(readFileSync(file, 'utf8')) }
}

test("the user's name for a server wins over its own, survives a restart and can be taken back", async (t) => {
  const { servers, start, call, opened, read } = await desktop(t, { current: 'home', list: [HOME, WORK] })
  await call('label', { id: 'home', name: '  Home  ' })
  await call('label', { id: 'here', name: 'Laptop' })
  servers.rename('vps-8')
  const names = () => start().names().map(({ name }) => name)
  assert.deepEqual(names(), ['Laptop', 'Home', 'work.example.com'])
  await call('pick', 'work')
  await call('pick', 'home')
  assert.deepEqual(opened, ['work.example.com', 'Home'])
  await call('label', { id: 'home', name: ' ' })
  await call('label', { id: 'here', name: '' })
  await call('label', { id: 'unknown', name: 'X' })
  assert.deepEqual(names(), ['This computer', 'vps-8', 'work.example.com'])
  assert.deepEqual(read().labels, {})
})

test('removing a server forgets it, and removing the open one switches to this computer', async (t) => {
  const { servers, call, opened, removed, read } = await desktop(t, { current: 'home', list: [HOME, WORK], labels: { home: 'Home' } })
  await call('remove', 'work')
  assert.deepEqual([servers.active().id, opened, removed], ['home', [], ['work']])
  await call('remove', 'home')
  assert.deepEqual([servers.active().id, opened, removed], ['here', ['This computer'], ['work', 'home']])
  assert.deepEqual(read(), { current: 'here', list: [], labels: {} })
  await call('remove', 'here')
  assert.deepEqual([servers.names().length, removed.length], [1, 2])
})

test("a server's own page cannot rename or remove servers", async (t) => {
  const { servers, call } = await desktop(t, { current: 'home', list: [HOME] })
  assert.ok((await call('remove', 'home', 'meldbot')).error)
  assert.ok((await call('label', { id: 'home', name: 'X' }, 'meldbot')).error)
  assert.deepEqual(servers.names().map(({ name }) => name), ['This computer', 'vps-7'])
})
