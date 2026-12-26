// Run with node --test handoff.test.js after npm ci, with Chrome installed.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { chromium } from 'playwright-core'
import { createViewer } from '../../server/viewer.js'

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

test('Chrome → MCP → viewer → manual click → agent snapshot', { timeout: 30000 }, async t => {
  const site = createServer((_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end('<button style="width:95vw;height:95vh" onclick="this.textContent=12345">Verify you are human</button>')
  })
  const port = await listen(site)
  t.after(() => site.close())
  const reserve = createServer()
  const debug = await listen(reserve)
  reserve.close()
  const chrome = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), args: [`--remote-debugging-port=${debug}`] })
  t.after(() => chrome.close())
  const temp = createServer()
  const tools = await listen(temp)
  temp.close()
  const host = `127.0.0.1:${tools}`
  const address = 'http://' + host
  const home = await mkdtemp(join(tmpdir(), 'meldbot-handoff-'))
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 3 }))
  const child = spawn(process.execPath, ['server.js'], {
    cwd: new URL('.', import.meta.url), stdio: 'inherit', windowsHide: true,
    env: { ...process.env, HOME: home, BIND: '127.0.0.1', ALLOWED_HOST: host, PORT: String(tools), CDP: 'http://127.0.0.1:' + debug },
  })
  t.after(() => child.kill())
  for (let i = 0; i < 80; i++) {
    if (await fetch(address + '/health').then(r => r.ok, () => false)) break
    await wait(100)
  }
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp?chat=c&agent=a', address)))
  t.after(() => client.close())
  const call = (name, args = {}) => client.callTool({ name, arguments: args })
  const nav = await call('browser_navigate', { url: 'http://127.0.0.1:' + port })
  assert.match(nav.content[0].text, /needs-user/)
  const pending = call('browser_request_takeover')
  pending.catch(() => {})
  const viewer = createViewer({ address })
  const place = { chat: 'c', agent: 'a' }
  const stop = new AbortController()
  t.after(() => stop.abort())
  for await (const event of await viewer(place, AbortSignal.any([stop.signal, AbortSignal.timeout(8000)]))) {
    const token = event.screens[0]?.control
    if (!token) continue
    await viewer.control({ ...place, token, action: 'click', x: 0.5, y: 0.5 })
    await viewer.control({ ...place, token, action: 'resume' })
    await assert.rejects(viewer.control({ ...place, token, action: 'resume' }))
    break
  }
  assert.match((await pending).content[0].text, /Control returned/)
  assert.match(JSON.stringify(await call('browser_snapshot')), /12345/)
})
