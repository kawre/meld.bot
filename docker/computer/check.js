// Run by install.sh inside the agents' computer: the internet and the browser must work, everything private must not.
// usage: node check.js ADDRESS...   (addresses of the host)
import { lookup } from 'node:dns/promises'
import { request } from 'node:http'
import { connect } from 'node:net'
import { networkInterfaces } from 'node:os'

const proxy = new URL(process.env.PROXY)
const problems = []
const fail = (text) => problems.push(text)

/** "refused" also means that the address was reached. */
const reaches = (host, port) =>
  new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 2500 })
    const end = (answer) => {
      socket.destroy()
      resolve(answer)
    }
    socket.on('connect', () => end(true)).on('timeout', () => end(false)).on('error', ({ code }) => end(code === 'ECONNREFUSED'))
  })

/** Status the gateway gives for a tunnel. */
const tunnel = (target) =>
  new Promise((resolve) => {
    request({ host: proxy.hostname, port: proxy.port, method: 'CONNECT', path: target, timeout: 10_000 })
      .on('connect', ({ statusCode }, socket) => {
        socket.destroy()
        resolve(statusCode)
      })
      .on('timeout', function () { this.destroy() })
      .on('error', () => resolve(0))
      .end()
  })

const own = Object.values(networkInterfaces()).flat().filter(({ family, internal }) => family === 'IPv4' && !internal)
const bridges = own.map(({ address }) => address.replace(/\d+$/, '1')).filter((address) => !own.some((one) => one.address === address))
const hosts = [...new Set([...process.argv.slice(2), ...bridges])]
const { address: gateway } = await lookup(proxy.hostname)

await Promise.all([
  // The gateway may well have the first address of this network.
  ...hosts.filter((host) => host !== gateway).map(async (host) => (await reaches(host, 22)) && fail(`the host is reachable at ${host}`)),
  ...hosts.map(async (host) => (await tunnel(`${host}:443`)) !== 403 && fail(`the gateway lets through to ${host}`)),
  reaches('1.1.1.1', 443).then((open) => open && fail('the internet is reachable around the gateway')),
  lookup('server').then(() => fail('the Meldbot server is visible'), () => {}),
  lookup('vault').then(() => fail('the vault with private tokens is visible'), () => {}),
  tunnel('example.com:443').then((status) => status !== 200 && fail(`no internet through the gateway (${status})`)),
  (async () => {
    const cdp = 'http://127.0.0.1:9222/json'
    const { id } = await (await fetch(`${cdp}/new?https://example.com/`, { method: 'PUT' })).json()
    let title
    for (let left = 20; left && title !== 'Example Domain'; left--) {
      await new Promise((resolve) => setTimeout(resolve, 500))
      title = (await (await fetch(`${cdp}/list`)).json()).find((tab) => tab.id === id)?.title
    }
    await fetch(`${cdp}/close/${id}`)
    if (title !== 'Example Domain') fail('the browser cannot open a page')
  })().catch(() => fail('the browser is not running')),
])

for (const text of problems) console.error(`- ${text}`)
if (!problems.length) console.log(`The agents' computer works and cannot reach: ${hosts.join(', ')}, the Meldbot server.`)
process.exit(problems.length ? 1 : 0)
