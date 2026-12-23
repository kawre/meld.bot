// The only way in and out of the agents' computer.
// - Out: an HTTP proxy to the public internet. Private networks, this host and other containers are refused.
// - In: the Meldbot server reaches the computer's tools through a plain TCP forward.
import { lookup } from 'node:dns/promises'
import { createServer as createHttpServer, request } from 'node:http'
import { BlockList, connect, createServer, isIPv4 } from 'node:net'
import { pathToFileURL } from 'node:url'

const PRIVATE = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24',
  '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
]

/** @param {string[]} [extra] public addresses of this host; its own firewall does not see traffic from containers */
export function createFilter(extra = []) {
  const blocked = new BlockList()
  for (const range of PRIVATE) {
    const [address, bits] = range.split('/')
    blocked.addSubnet(address, Number(bits))
  }
  for (const address of extra) if (isIPv4(address)) blocked.addAddress(address)

  /** Resolves once and returns the address to connect to, so a name cannot change its mind after the check. */
  return async function allow(host, port) {
    // Web and high ports only: no mail, SSH or other system services.
    if (!(port === 80 || port === 443 || (port >= 1024 && port <= 65535))) throw new Error('port not allowed')
    const addresses = await lookup(host.replace(/^\[|\]$/g, ''), { family: 4, all: true })
    const open = addresses.find(({ address }) => isIPv4(address) && !blocked.check(address))
    if (!open) throw new Error('address not allowed')
    return open.address
  }
}

export function createProxy(allow) {
  const refuse = (error) => {
    const known = /not allowed$/.test(error.message)
    return { status: known ? 403 : 502, text: `Meldbot gateway: ${known ? error.message : 'cannot reach this address'}\n` }
  }

  const server = createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url)
      if (url.protocol !== 'http:') throw new Error('protocol not allowed')
      const port = Number(url.port || 80)
      const { 'proxy-connection': _connection, 'proxy-authorization': _login, ...headers } = req.headers
      const host = await allow(url.hostname, port)
      const out = request({ host, port, method: req.method, path: url.pathname + url.search, headers: { ...headers, host: url.host } }, (answer) => {
        res.writeHead(answer.statusCode, answer.headers)
        answer.pipe(res)
      })
      out.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()))
      res.on('close', () => out.destroy())
      req.pipe(out)
    } catch (error) {
      const { status, text } = refuse(error)
      res.writeHead(status, { 'content-type': 'text/plain' }).end(text)
    }
  })

  server.on('connect', async (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    try {
      const { hostname, port } = new URL(`http://${req.url}`)
      const target = Number(port || 80)
      const out = connect(target, await allow(hostname, target))
      join(socket, out)
      out.once('connect', () => {
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        out.write(head)
        socket.pipe(out).pipe(socket)
      })
    } catch (error) {
      const { status, text } = refuse(error)
      socket.end(`HTTP/1.1 ${status} Refused\r\ncontent-type: text/plain\r\nconnection: close\r\n\r\n${text}`)
    }
  })
  return server
}

/** One side closing or failing closes the other. */
function join(a, b) {
  for (const [one, other] of [[a, b], [b, a]]) one.on('error', () => other.destroy()).on('close', () => other.destroy())
}

export const createForward = (host, port) =>
  createServer((socket) => {
    const out = connect(port, host)
    join(socket, out)
    socket.pipe(out).pipe(socket)
  })

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { BLOCK = '', BIND = '0.0.0.0', PROXY_PORT = 3128, TOOLS_PORT = 8931, COMPUTER = 'computer' } = process.env
  createProxy(createFilter(BLOCK.split(/[\s,]+/).filter(Boolean))).listen(PROXY_PORT, BIND)
  createForward(COMPUTER, 8931).listen(TOOLS_PORT, BIND)
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit())
}
