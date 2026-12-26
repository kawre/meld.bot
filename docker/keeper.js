import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer, request } from 'node:http'
import { pathToFileURL } from 'node:url'

const LABEL = 'meldbot.agent'
const GIGA = 1024 ** 3
const digest = (text) => createHash('sha256').update(text).digest()
export const nameOf = (agent) => `meldbot-agent-${digest(agent).toString('hex').slice(0, 16)}`

export const createDocker = (socketPath = '/var/run/docker.sock') => (method, path, body, allowed = []) =>
  new Promise((resolve, reject) => {
    const text = body && JSON.stringify(body)
    const req = request({ socketPath, method, path, headers: text ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } : {} }, async (res) => {
      try {
        const chunks = []
        for await (const chunk of res) chunks.push(chunk)
        const answer = Buffer.concat(chunks).toString()
        if (res.statusCode >= 400 && !allowed.includes(res.statusCode)) throw new Error(`Docker ${method} ${path}: ${res.statusCode} ${answer}`)
        resolve({ status: res.statusCode, data: answer.startsWith('{') || answer.startsWith('[') ? JSON.parse(answer) : null })
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
    req.end(text)
  })

export function specOf(name, { image, env = [] }) {
  return {
    Image: image,
    Hostname: 'computer',
    Labels: { [LABEL]: name },
    Env: ['PROXY=http://gateway:3128', `ALLOWED_HOST=${name}:8931`, 'ON_DEMAND=1', ...env],
    HostConfig: {
      NetworkMode: name,
      Mounts: [{ Type: 'volume', Source: name, Target: '/home/agent' }],
      Init: true,
      CapDrop: ['ALL'],
      SecurityOpt: ['no-new-privileges:true'],
      ShmSize: GIGA / 2,
      Memory: 1.5 * GIGA,
      MemorySwap: 1.5 * GIGA,
      NanoCpus: 2e9,
      PidsLimit: 512,
    },
  }
}

export function createKeeper({ docker, image, gateway, limit = 3, idle = 15 * 60_000, env }) {
  const running = new Map()
  const waiting = []
  let turn = Promise.resolve()

  const queue = (job) => {
    const result = turn.then(job)
    turn = result.catch(() => {})
    return result
  }

  async function boot(name) {
    const { status } = await docker('GET', `/containers/${name}/json`, undefined, [404])
    if (status === 404) {
      const network = await docker('GET', `/networks/${name}`, undefined, [404])
      if (network.status === 404) {
        await docker('POST', '/networks/create', {
          Name: name, Internal: true, Labels: { [LABEL]: name }, Options: { 'com.docker.network.bridge.gateway_mode_ipv4': 'isolated' },
        })
      }
      await docker('POST', `/containers/create?name=${name}`, specOf(name, { image, env }))
    }
    const { data } = await docker('GET', `/networks/${name}`)
    const { data: door } = await docker('GET', `/containers/${gateway}/json`)
    if (!Object.hasOwn(data.Containers ?? {}, door.Id)) {
      await docker('POST', `/networks/${name}/connect`, { Container: door.Id, EndpointConfig: { Aliases: ['gateway'] } })
    }
    await docker('POST', `/containers/${name}/start`)
  }

  const halt = async (name) => {
    clearTimeout(running.get(name)?.timer)
    await docker('POST', `/containers/${name}/stop?t=15`, undefined, [404])
    running.delete(name)
  }

  function rest(name, entry) {
    entry.timer = setTimeout(() => queue(async () => {
      if (running.get(name) === entry && entry.users === 0) await halt(name)
    }).catch(console.error), idle)
    entry.timer.unref?.()
  }

  const settle = () => queue(async () => {
    while (waiting.length > 0) {
      const { name, resolve, reject } = waiting[0]
      let entry = running.get(name)
      if (!entry && running.size >= limit) {
        const [oldest] = [...running].filter(([, { users }]) => users === 0).sort(([, a], [, b]) => a.used - b.used)
        if (!oldest) return
        await halt(oldest[0])
      }
      waiting.shift()
      try {
        if (!entry) {
          await boot(name)
          entry = { users: 0, used: 0 }
          running.set(name, entry)
        }
        clearTimeout(entry.timer)
        entry.users++
        resolve(name)
      } catch (error) {
        reject(error)
      }
    }
  })

  return {
    async restore() {
      const filters = encodeURIComponent(JSON.stringify({ label: [LABEL] }))
      const { data } = await docker('GET', `/containers/json?filters=${filters}`)
      for (const { Labels } of data) {
        const entry = { users: 0, used: Date.now() }
        running.set(Labels[LABEL], entry)
        rest(Labels[LABEL], entry)
      }
    },
    start(agent) {
      const { promise, resolve, reject } = Promise.withResolvers()
      waiting.push({ name: nameOf(agent), resolve, reject })
      settle().catch(reject)
      return promise
    },
    release(agent) {
      const name = nameOf(agent)
      const entry = running.get(name)
      if (!entry || entry.users === 0) return false
      entry.used = Date.now()
      if (--entry.users === 0) rest(name, entry)
      settle().catch(console.error)
      return true
    },
    reset: (agent) => queue(async () => {
      const name = nameOf(agent)
      if (running.get(name)?.users > 0) return false
      await halt(name)
      await docker('DELETE', `/containers/${name}?force=1`, undefined, [404])
      await docker('DELETE', `/volumes/${name}`, undefined, [404])
      return true
    }),
    running: () => [...running.keys()],
  }
}

export function serve(keeper, access) {
  const secret = digest(access)
  return createServer(async (req, res) => {
    try {
      if (req.url === '/health') return res.writeHead(200).end('ok')
      if (!timingSafeEqual(digest(String(req.headers['x-access'] ?? '')), secret)) return res.writeHead(403).end()
      const { pathname, searchParams } = new URL(req.url, 'http://keeper')
      const agent = searchParams.get('agent')
      const action = pathname.slice(1)
      if (req.method !== 'POST' || !agent || agent.length > 200 || !['start', 'release', 'reset'].includes(action)) return res.writeHead(400).end()
      const result = await keeper[action](agent)
      if (action === 'start' && res.destroyed) return keeper.release(agent)
      res.writeHead(result ? 200 : 409, { 'content-type': 'application/json' }).end(JSON.stringify({ name: nameOf(agent) }))
    } catch (error) {
      console.error(error)
      if (!res.headersSent) res.writeHead(503).end()
    }
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { MELDBOT_KEEPER_ACCESS, IMAGE = 'meldbot/computer', GATEWAY = 'meldbot-gateway-1', LIMIT = 3, BIND = '0.0.0.0' } = process.env
  if (!MELDBOT_KEEPER_ACCESS) throw new Error('MELDBOT_KEEPER_ACCESS is missing')
  const keeper = createKeeper({ docker: createDocker(), image: IMAGE, gateway: GATEWAY, limit: Number(LIMIT) })
  await keeper.restore()
  serve(keeper, MELDBOT_KEEPER_ACCESS).listen(8933, BIND)
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit())
}
