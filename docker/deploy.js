// `npm run deploy -- HOST [--now] [--full]`: sends the version in progress to a server over SSH, without a release.
// By default only the code goes, in seconds; the server must first allow it: MELDBOT_DEV_USER in README.md.
// `--full` also replaces the containers themselves. It asks for the sudo password on the server, because it can change anything there.
// `--now` interrupts replies in progress.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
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

/** What a full install needs, as one archive: the same two files as in a release, and the script that installs them. */
export function bundle(files) {
  const script = (name) => files.find((file) => file.name === name).data
  return pack([
    { name: 'meldbot-server.tgz', data: gzipSync(pack(files, 0)) },
    { name: 'install.sh', data: script('docker/get.sh') },
    { name: 'update.sh', data: script('docker/update.sh') },
  ], 0)
}

/** Unpacks the bundle into a new folder on the server and says where. */
const RECEIVE = 'd=$(mktemp -d) && tar -xf - -C "$d" && echo "$d"'
/** The folder goes away also when the install fails. */
export function installCommand(folder, now) {
  if (!/^\/[\w./-]+$/.test(folder)) throw new Error('The server did not say where it put the files.')
  return `sudo env ${now ? 'MELDBOT_NOW=1 ' : ''}bash ${folder}/update.sh full ${folder}; code=$?; rm -rf ${folder}; exit $code`
}

/**
 * Runs commands on the server. What a command prints is returned when `quiet`, otherwise shown.
 * @param {string} host
 * @param {(args: string[], options: import('node:child_process').SpawnOptions) => import('node:child_process').ChildProcess} [start]
 */
export const connect = (host, start = (args, options) => spawn('ssh', args, options)) =>
  async (command, { options = [], input, quiet = false }) => {
    const child = start([...options, '-o', 'ConnectTimeout=15', host, command], { stdio: [input ? 'pipe' : 'inherit', quiet ? 'pipe' : 'inherit', 'inherit'] })
    // When the server refuses early, its own message says why.
    child.stdin?.on('error', () => {}).end(input)
    let out = ''
    child.stdout?.setEncoding('utf8').on('data', (text) => (out += text))
    const [code] = await once(child, 'close').catch((error) => {
      throw new Error(`Could not start ssh: ${error.message}`)
    })
    if (code) throw new Error('The version was not installed.')
    return out.trim()
  }

/** @param {ReturnType<typeof connect>} ssh */
export async function deploy(files, { now = false, full = false }, ssh, say = console.log) {
  const data = full ? bundle(files) : parcel(files, { now })
  say(`Sending ${(data.length / 1e6).toFixed(1)} MB.`)
  const alone = ['-o', 'BatchMode=yes']
  if (!full) return void (await ssh('sudo -n /usr/local/lib/meldbot/update dev', { options: alone, input: data }))
  const folder = await ssh(RECEIVE, { options: alone, input: data, quiet: true })
  // A terminal, so that sudo can ask for the password. Only the server sees it.
  await ssh(installCommand(folder, now), { options: ['-t'] })
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const host = args.find((arg) => !arg.startsWith('-')) ?? process.env.MELDBOT_DEPLOY
  if (!host || host.startsWith('-')) {
    console.error('Which server? For example: npm run deploy -- my-server')
    process.exit(1)
  }
  const started = Date.now()
  try {
    await deploy(await collect(path.join(import.meta.dirname, '..')), { now: args.includes('--now'), full: args.includes('--full') }, connect(host))
    console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)} s.`)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
