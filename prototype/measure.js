import { execFile } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import { createDocker, createKeeper, nameOf, specOf } from '../docker/keeper.js'

const run = promisify(execFile)
const docker = createDocker()
const GATEWAY = 'measure-gateway'
const IDLE = 25_000
const PAGES = ['https://example.com/', 'https://en.wikipedia.org/wiki/Poland', 'https://developer.mozilla.org/en-US/docs/Web/CSS', 'https://github.com/microsoft/playwright']
const rows = []
const checks = []
const note = (what, value) => {
  rows.push([what, value])
  console.log(`${what}: ${value}`)
}
const check = (what, ok, detail = '') => {
  checks.push([what, ok])
  console.log(`${ok ? 'ok' : 'FAILED'}: ${what} ${ok ? '' : detail}`)
}
const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`

async function agent(name, ...steps) {
  const { stdout } = await run('docker', ['exec', GATEWAY, 'node', '/app/prototype/agent.js', name, JSON.stringify(steps)], { maxBuffer: 1e8 })
  const results = JSON.parse(stdout)
  for (const { tool, failed, text } of results) if (failed) console.log(`${name} ${tool} failed: ${text}`)
  return results
}
const shell = (command) => ['shell', { command }]
const visit = (url) => ['browser_navigate', { url }]
const newTab = ['browser_tabs', { action: 'new' }]
const manyPages = PAGES.flatMap((url, index) => (index ? [newTab, visit(url)] : [visit(url)]))

async function folder(name) {
  const { data } = await docker('GET', `/containers/${name}/json`)
  return `/sys/fs/cgroup${readFileSync(`/proc/${data.State.Pid}/cgroup`, 'utf8').trim().split('::')[1]}`
}
async function memory(name) {
  const stat = Object.fromEntries(readFileSync(`${await folder(name)}/memory.stat`, 'utf8').trim().split('\n').map((line) => line.split(' ')).map(([key, value]) => [key, Number(value)]))
  return (stat.anon + stat.shmem + stat.kernel - stat.slab_reclaimable) / 1e6
}
async function settled(name) {
  const values = []
  for (let index = 0; index < 5; index++) {
    values.push(await memory(name))
    await wait(1000)
  }
  return median(values)
}
const mb = async (...names) => `${Math.round((await Promise.all(names.map(settled))).reduce((sum, value) => sum + value, 0))} MB`

const always = 'measure-always'
await docker('POST', '/networks/create', { Name: always, Internal: true, Options: { 'com.docker.network.bridge.gateway_mode_ipv4': 'isolated' } })
await docker('POST', `/networks/${always}/connect`, { Container: GATEWAY, EndpointConfig: { Aliases: ['gateway'] } })
const spec = specOf(always, { image: 'meldbot/computer' })
spec.Env = spec.Env.filter((one) => !one.startsWith('ON_DEMAND'))
spec.HostConfig.Memory = spec.HostConfig.MemorySwap = 3 * 1024 ** 3
await docker('POST', `/containers/create?name=${always}`, spec)
let start = performance.now()
await docker('POST', `/containers/${always}/start`)
await agent(always)
note('Always on: start until the tools answer', seconds(performance.now() - start))
await wait(8000)
note('Always on: memory with nothing open', await mb(always))
await agent(always, visit(PAGES[0]))
note('Always on: memory with 1 simple page', await mb(always))
await agent(always, ...manyPages)
note('Always on: memory with 4 more real pages', await mb(always))
await docker('DELETE', `/containers/${always}?force=1`)

const keeper = createKeeper({ docker, image: 'meldbot/computer', gateway: GATEWAY, limit: 3, idle: 10 * 60_000, env: [`BROWSER_IDLE=${IDLE}`] })
const cold = []
const names = []
for (const one of ['one', 'two', 'three']) {
  start = performance.now()
  const name = await keeper.start(one)
  await agent(name)
  cold.push(performance.now() - start)
  names.push(name)
}
const [one, two, three] = names
note('On demand: a new computer until the tools answer (median of 3)', seconds(median(cold)))
note('On demand: memory before any tool', await mb(one))
await agent(one, shell('echo secret > ~/note.txt; for i in 1 2 3; do ls -la / >/dev/null; done'))
note('On demand: memory with commands only', await mb(one))
note('On demand: 3 computers with commands only, together', await mb(...names))

const first = await Promise.all([one].map((name) => agent(name, visit(PAGES[0]))))
note('On demand: first page, browser included', seconds(first[0][0].ms))
note('On demand: memory with 1 simple page', await mb(one))
const real = await agent(one, visit(PAGES[1]))
check('a real page opens through the gateway', !real[0].failed && /Poland/.test(real[0].text), real[0].text)
const many = await agent(one, ...manyPages)
check('4 real pages open', many.every(({ failed }) => !failed))
note('On demand: memory with 4 real pages', await mb(one))
note('On demand: highest memory so far', `${Math.round(readFileSync(`${await folder(one)}/memory.peak`, 'utf8') / 1e6)} MB with file cache`)

const cookie = await agent(one, visit(PAGES[0]), ['browser_evaluate', { function: '() => { document.cookie = "kept=yes; max-age=86400"; localStorage.kept = "yes" }' }])
check('a login can be saved', cookie.every(({ failed }) => !failed))
await wait(IDLE + 8000)
const [processes] = await agent(one, shell('ps -eo args | grep -c "[/]chromium/chromium"; cat ~/.browser-tabs.json'))
check('an idle browser goes to sleep and notes its tabs', /^0\n\[/.test(processes.text), processes.text)
note('On demand: memory after the browser fell asleep', await mb(one))
const again = await agent(one, visit(PAGES[0]), ['browser_evaluate', { function: '() => document.cookie + "|" + localStorage.kept' }], ['browser_tabs', { action: 'list' }])
note('On demand: first page after sleep, tabs restored', seconds(again[0].ms))
check('logins outlive the sleep of the browser', /kept=yes\|yes/.test(again[1].text), again[1].text)
check('tabs come back', (again[2].text.match(/^- \d+:/gm) ?? []).length > 1, again[2].text)

start = performance.now()
await docker('POST', `/containers/${one}/stop?t=15`)
note('On demand: stopping a computer with an open browser', seconds(performance.now() - start))
start = performance.now()
await docker('POST', `/containers/${one}/start`)
await agent(one)
note('On demand: a stopped computer until the tools answer', seconds(performance.now() - start))
const kept = await agent(one, shell('cat ~/note.txt'), visit(PAGES[0]), ['browser_evaluate', { function: '() => document.cookie' }])
check('files and logins outlive the stop of the computer', /secret/.test(kept[0].text) && /kept=yes/.test(kept[2].text), JSON.stringify(kept))

const { data } = await docker('GET', `/containers/${two}/json`)
const address = data.NetworkSettings.Networks[two].IPAddress
const reach = (target) => shell(`curl --noproxy '*' -s -m 4 -o /dev/null http://${target}/health; echo "code $?"`)
const { stdout: hosts } = await run('hostname', ['-I'])
const walls = await agent(one, reach(`${address}:8931`), reach(`${two}:8931`), reach('1.1.1.1'), reach(`${hosts.trim().split(' ')[0]}:22`), shell(`curl -s -m 8 -o /dev/null -w '%{http_code}' http://${address}:8931/health`), shell('ls ~/note.txt'))
check('no way to the computer of another agent', [0, 1].every((index) => /code [1-9]/.test(walls[index].text)), JSON.stringify(walls))
check('no way around the gateway, nor to the host', [2, 3].every((index) => /code [1-9]/.test(walls[index].text)), JSON.stringify(walls))
check('the gateway does not lead to another agent either', /403|502|000/.test(walls[4].text), walls[4].text)
const [other] = await agent(two, shell('ls ~/note.txt'))
check('another agent does not see the files', other.failed && !walls[5].failed, other.text)

await Promise.all(names.map((name) => agent(name, visit(PAGES[1]))))
note('On demand: 3 computers with 1 real page each, together (the first restored its tabs too)', await mb(...names))

let ready = false
const fourth = keeper.start('four').then((name) => ((ready = true), name))
await wait(2000)
check('a fourth agent waits for a free place', !ready)
start = performance.now()
keeper.release('two')
const late = await fourth
await agent(late)
note('On demand: switching a place to a waiting agent', seconds(performance.now() - start))
check('the idle computer gave up its place', !keeper.running().includes(two) && keeper.running().includes(nameOf('four')))

const table = (head, lines) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...lines.map((line) => `| ${line.join(' | ')} |`)].join('\n')
const summary = `${table(['Measurement', 'Result'], rows)}\n\n${table(['Check', 'Passed'], checks.map(([what, ok]) => [what, ok ? 'yes' : '**no**']))}\n`
console.log(`\n${summary}`)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary)
process.exit(checks.every(([, ok]) => ok) ? 0 : 1)
