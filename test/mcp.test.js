import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClient } from '../server/mcp.js'

test('concurrent calls share one renewal when their MCP session expires', async (t) => {
  let opened = 0
  let expired = false
  t.mock.method(globalThis, 'fetch', async (_, { body, headers }) => {
    const { id, method, params } = JSON.parse(body)
    if (method === 'initialize') return Response.json({ id, result: {} }, { headers: { 'mcp-session-id': String(++opened) } })
    if (method === 'notifications/initialized') return new Response(null, { status: 202 })
    if (expired && headers['mcp-session-id'] === '1') return new Response(null, { status: 404 })
    return Response.json({ id, result: { structuredContent: params.arguments } })
  })
  const client = createClient({ name: 'Test', url: 'https://example.test', token: 'test' })
  await client.call('read', {})
  expired = true
  const inputs = [{ n: 1 }, { n: 2 }]
  assert.deepEqual(await Promise.all(inputs.map(input => client.call('read', input))), inputs)
  assert.equal(opened, 2)
})
