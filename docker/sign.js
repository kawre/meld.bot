import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline/promises'

const REPO = 'kawre/meld.bot'
const FILES = ['install.sh', 'meldbot-server.tgz']
const NAMESPACE = 'meldbot-release'

export const listFiles = (version, files) =>
  [`meldbot ${version}`, ...files.map(({ name, data }) => `${createHash('sha256').update(data).digest('hex')}  ${name}`), ''].join('\n')

export function readDraft(tag, { isDraft, targetCommitish }) {
  if (!isDraft) throw new Error(`${tag} is already published, so it cannot be signed any more.`)
  if (!/^[0-9a-f]{40}$/.test(targetCommitish)) throw new Error(`${tag} does not say which commit it is.`)
  return targetCommitish
}

export function start(command, args, { quiet = false, failed = `${command} ${args[0] ?? ''}`.trim() + ' failed, so nothing was published.', ...options } = {}) {
  const { status, stdout, error } = spawnSync(command, args, { encoding: 'utf8', stdio: ['inherit', quiet ? 'pipe' : 'inherit', 'inherit'], ...options })
  if (error) throw new Error(`Could not start ${command}: ${error.message}`)
  if (status !== 0) throw new Error(failed)
  return stdout?.trim() ?? ''
}

export function sign(folder, version, key, publicKey, run = start) {
  const list = path.join(folder, 'meldbot.sums')
  writeFileSync(list, listFiles(version, FILES.map((name) => ({ name, data: readFileSync(path.join(folder, name)) }))))
  rmSync(`${list}.sig`, { force: true })
  run('ssh-keygen', ['-Y', 'sign', '-f', key, '-n', NAMESPACE, list])
  const signers = path.join(folder, 'signers')
  writeFileSync(signers, `meldbot ${publicKey.trim()}\n`)
  run('ssh-keygen', ['-Y', 'verify', '-f', signers, '-I', 'meldbot', '-n', NAMESPACE, '-s', `${list}.sig`], { quiet: true, stdio: ['pipe', 'pipe', 'inherit'], input: readFileSync(list) })
  rmSync(signers)
  return [...FILES.map((name) => path.join(folder, name)), list, `${list}.sig`]
}

async function askUser(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await prompt.question(question)
  prompt.close()
  return answer
}

export async function release(tag, { key, run = start, ask = askUser, say = console.log }) {
  const version = /^v(\d+\.\d+\.\d+)$/.exec(tag ?? '')?.[1]
  if (!version) throw new Error('Which release? For example: npm run release:sign -- v1.5.0')
  if (!existsSync(key)) throw new Error(`There is no key at ${key}. See "Signed releases" in README.md.`)

  const commit = readDraft(tag, JSON.parse(run('gh', ['release', 'view', tag, '--repo', REPO, '--json', 'isDraft,targetCommitish'], { quiet: true })))
  const url = `https://github.com/${REPO}.git`
  run('git', ['fetch', '--quiet', '--tags', url])
  run('git', ['fetch', '--quiet', url, 'main'])
  run('git', ['merge-base', '--is-ancestor', commit, 'FETCH_HEAD'], { failed: `${tag} was not made from the main branch, so nothing was signed.` })
  const before = run('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*', `${commit}^`], { quiet: true })
  say(`${tag} is ${commit}. New since ${before}:\n`)
  run('git', ['--no-pager', 'log', '--format=%h %an: %s', `${before}..${commit}`])
  const answer = await ask(`\nIs this what you want to run as root on your servers? Type ${tag} to sign it: `)
  if (answer.trim() !== tag) throw new Error('Nothing was signed.')

  const root = mkdtempSync(path.join(os.tmpdir(), 'meldbot-release-'))
  const copy = path.join(root, 'project')
  try {
    run('git', ['-c', 'core.autocrlf=false', 'worktree', 'add', '--quiet', '--detach', copy, commit])
    const npm = (args) => run(`npm ${args}`, [], { cwd: copy, shell: true })
    npm('ci --ignore-scripts --no-fund --no-audit')
    npm('run package:server')
    const built = JSON.parse(readFileSync(path.join(copy, 'package.json'), 'utf8')).version
    if (built !== version) throw new Error(`The commit has version ${built}, not ${version}.`)
    const publicKey = path.join(copy, 'docker', 'release.pub')
    if (!existsSync(publicKey)) throw new Error('This release has no docker/release.pub, so servers could not check the signature.')
    const files = sign(path.join(copy, 'release', 'server'), version, key, readFileSync(publicKey, 'utf8'), run)
    run('gh', ['release', 'upload', tag, ...files, '--clobber', '--repo', REPO])
    run('gh', ['release', 'edit', tag, '--draft=false', '--repo', REPO])
    say(`${tag} is signed and published.`)
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', copy], { stdio: 'ignore' })
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

if (import.meta.main) {
  try {
    await release(process.argv[2], { key: process.env.MELDBOT_RELEASE_KEY || path.join(os.homedir(), '.ssh', 'meldbot-release') })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
