import { writeFileSync } from 'node:fs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import playwright from '@playwright/mcp'

const [near, far] = InMemoryTransport.createLinkedPair()
const driver = await playwright.createConnection({ capabilities: ['vision'] }, () => {
  throw new Error('No browser is needed to list the tools')
})
const client = new Client({ name: 'computer', version: '1.0.0' })
await driver.connect(far)
await client.connect(near)
writeFileSync(process.argv[2], JSON.stringify((await client.listTools()).tools))
process.exit()
