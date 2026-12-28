// Asking the host for an update. The container cannot reach the host, so it only leaves an empty file in the database
// folder; the host (docker/update.sh) removes it, installs the newest release and describes the progress in a read-only folder.
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { shared } from '../providers/process.js'

const LATEST = 'https://github.com/kawre/meld.bot/releases/latest'
const STATES = ['idle', 'checking', 'current', 'updating', 'later', 'done', 'failed', 'error']
/** The host takes a request within a second or two. */
const PATIENCE = 60_000
/** Longer than the longest update; after that the host must have been switched off halfway. */
const LONGEST = 3 * 60 * 60_000

const ageOf = (file) => {
  const time = statSync(file, { throwIfNoEntry: false })?.mtimeMs
  return time === undefined ? undefined : Date.now() - time
}

/**
 * @param {object} options
 * @param {string} options.folder the database folder
 * @param {string} options.status the folder where the host describes updates
 * @param {typeof fetch} [options.fetch]
 */
export function createUpdates({ folder, status, fetch = globalThis.fetch }) {
  const find = shared(async () => {
    const response = await fetch(LATEST, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(5000) })
    return response.headers.get('location').match(/\/v(\d+\.\d+\.\d+)$/)[1]
  }, 60_000)
  /** The version of the newest release, or null when GitHub does not answer. Its address redirects to the release. */
  const latest = () => find().catch(() => null)

  const request = path.join(folder, 'update')
  const file = path.join(status, 'status')
  /** Without the host's file nothing would answer a request. */
  const available = () => ageOf(file) !== undefined

  function state() {
    const [, name, version] = readFileSync(file, 'utf8').match(/^([a-z]+)(?: ([0-9.]+))?\n?$/) ?? []
    const known = STATES.includes(name) ? { state: name, ...(version && { version }) } : { state: 'idle' }
    const working = known.state === 'checking' || known.state === 'updating'
    if (working && ageOf(file) < LONGEST) return known
    const waiting = ageOf(request)
    if (waiting !== undefined) return { state: waiting < PATIENCE ? 'checking' : 'error' }
    return working ? { state: 'error' } : known
  }
  return {
    available,
    latest,
    state,
    ask() {
      if (!['checking', 'updating'].includes(state().state)) writeFileSync(request, '')
      return state()
    },
  }
}
