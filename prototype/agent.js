import { Client } from '../docker/computer/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js'
import { StreamableHTTPClientTransport } from '../docker/computer/node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js'

const [name, steps] = process.argv.slice(2)
const origin = `http://${name}:8931`
const began = performance.now()
const results = []
while (!(await fetch(`${origin}/health`, { signal: AbortSignal.timeout(1000) }).then(({ ok }) => ok, () => false))) {
  if (performance.now() - began > 60_000) throw new Error('The computer did not start')
  await new Promise((resolve) => setTimeout(resolve, 20))
}
const list = JSON.parse(steps)
if (list.length > 0) {
  const client = new Client({ name: 'measure', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp?chat=c&agent=a', origin)))
  for (const [tool, args] of list) {
    const start = performance.now()
    const { content, isError } = await client.callTool({ name: tool, arguments: args }, undefined, { timeout: 120_000 })
    results.push({ tool, ms: Math.round(performance.now() - start), failed: Boolean(isError), text: content.map(({ text }) => text ?? '').join('\n').slice(0, 1500) })
  }
  await client.close()
}
console.log(JSON.stringify(results))
process.exit()
