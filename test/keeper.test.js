import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { createKeeper, nameOf, serve, specOf } from '../docker/keeper.js'

function docker() {
  const calls = []
  const made = new Set()
  const answer = async (method, path, body) => {
    calls.push(`${method} ${path}`)
    const name = path.match(/meldbot-agent-[0-9a-f]{16}/)?.[0] ?? body?.Name
    const kind = path.split('/')[1]
    if (method === 'POST' && path.includes('/create')) made.add(kind + name)
    if (method === 'GET' && name && !made.has(kind + name)) return { status: 404, data: null }
    return { status: 200, data: { Id: 'door', Containers: {} } }
  }
  answer.count = (part) => calls.filter((call) => call.includes(part)).length
  return answer
}
const make = (options) => {
  const run = docker()
  return { run, keeper: createKeeper({ docker: run, image: 'image', gateway: 'gateway', ...options }) }
}

test('a full house puts the longest idle computer to sleep, and otherwise makes the next agent wait', async () => {
  const { run, keeper } = make({ limit: 2 })
  assert.equal(await keeper.start('a'), nameOf('a'))
  await Promise.all([keeper.start('a'), keeper.start('b')])
  assert.equal(run.count('/containers/create'), 2)
  let ready = false
  const third = keeper.start('c').then(() => (ready = true))
  await wait(20)
  assert.equal(ready, false)
  keeper.release('a')
  await wait(20)
  assert.equal(ready, false, 'the other task of the same agent still runs')
  keeper.release('a')
  await third
  assert.deepEqual(keeper.running(), [nameOf('b'), nameOf('c')])
  assert.equal(keeper.release('a'), false)
  assert.equal(await keeper.reset('b'), false)
})

test('an unused computer stops, and starts again without being made anew', async () => {
  const { run, keeper } = make({ idle: 10 })
  await keeper.start('a')
  keeper.release('a')
  await wait(50)
  assert.deepEqual(keeper.running(), [])
  await keeper.start('a')
  assert.equal(run.count('/containers/create'), 1)
  assert.equal(run.count('/start'), 2)
})

test('the caller chooses only the agent, never what runs', async (t) => {
  const { keeper } = make()
  const server = serve(keeper, 'secret').listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const post = (path, access = 'secret') => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'x-access': access } }).then(({ status }) => status)
  assert.equal(await post('/start?agent=a', 'wrong'), 403)
  assert.equal(await post('/exec?agent=a'), 400)
  assert.equal(await post('/start'), 400)
  assert.equal(await post('/start?agent=../../x'), 200)
  assert.match(keeper.running()[0], /^meldbot-agent-[0-9a-f]{16}$/)
  const { HostConfig } = specOf('name', { image: 'image' })
  assert.deepEqual([HostConfig.CapDrop, HostConfig.SecurityOpt], [['ALL'], ['no-new-privileges:true']])
})
