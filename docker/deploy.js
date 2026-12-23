// `npm run deploy -- HOST [--now]`: sends the version in progress to a server over SSH, only the code and in seconds.
// The server must first allow it: MELDBOT_DEV_USER in README.md. `--now` interrupts replies in progress.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { collect, pack } from './pack.js'

const COMPUTER = 'docker/computer/'
/** What only a full install applies; the server compares it with its own. */
const RECIPE = ['compose.yaml', 'docker/server.Dockerfile', 'docker/computer/Dockerfile']

/** One line about the contents and two archives, as docker/update.sh reads them. The same files always give the same bytes. */
export function parcel(files, { now = false } = {}) {
  const archive = (list) => gzipSync(pack(list, 0))
  const server = archive(files.filter(({ name }) => !name.startsWith(COMPUTER)))
  const computer = archive(files.filter(({ name }) => name.startsWith(COMPUTER)).map(({ name, data }) => ({ name: name.slice(COMPUTER.length), data })))
  const recipe = createHash('sha256')
  for (const name of RECIPE) recipe.update(files.find((file) => file.name === name).data)
  return Buffer.concat([Buffer.from(`meldbot-dev ${server.length} ${computer.length} ${recipe.digest('hex')} ${Number(now)}\n`), server, computer])
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const host = args.find((arg) => !arg.startsWith('-')) ?? process.env.MELDBOT_DEPLOY
  if (!host || host.startsWith('-')) {
    console.error('Which server? For example: npm run deploy -- my-server')
    process.exit(1)
  }
  const started = Date.now()
  const data = parcel(await collect(path.join(import.meta.dirname, '..')), { now: args.includes('--now') })
  console.log(`Sending ${(data.length / 1e6).toFixed(1)} MB to ${host}.`)
  const ssh = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', host, 'sudo -n /usr/local/lib/meldbot/update dev'], { stdio: ['pipe', 'inherit', 'inherit'] })
  // When the server refuses early, its own message says why.
  ssh.stdin.on('error', () => {})
  ssh.stdin.end(data)
  ssh.on('error', (error) => {
    console.error(`Could not start ssh: ${error.message}`)
    process.exitCode = 1
  })
  ssh.on('close', (code) => {
    if (code) process.exitCode = 1
    else console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)} s.`)
  })
}
