// Signing in to accounts on the container server: the provider's program gives a link, the user signs in in their own browser,
// and the code from the page goes back to the program. Meldbot never sees the account password and does not store the code.
import { stripVTControlCharacters } from 'node:util'
import { ChatError } from '../core/ports.js'
import { PROGRAMS } from './programs.js'
import { killTree, run } from './process.js'

const PATIENCE = { link: 20_000, code: 45_000, all: 15 * 60_000 }
const failed = (text) => new ChatError('invalid', text)

/**
 * @param {string} id an account from `PROGRAMS`
 * @param {{folder: string, launch?: () => import('node:child_process').ChildProcess, patience?: typeof PATIENCE}} options
 */
export function createSignIn(id, { folder, launch, patience = PATIENCE }) {
  const { name, shows, login } = PROGRAMS[id]
  // Programs write to both outputs, and `run` reads only one.
  launch ??= () => run({ label: name, command: () => '/bin/bash', args: ['-c', `exec 2>&1; exec ${login}`], folder })
  /** The current or last sign-in; one per account, shared by all devices. */
  let current = null

  function open() {
    const child = launch()
    const session = { child, text: '', state: 'waiting', changed: Promise.withResolvers() }
    const change = () => {
      session.changed.resolve()
      session.changed = Promise.withResolvers()
    }
    const end = (state) => {
      if (session.state !== 'waiting') return
      clearTimeout(timer)
      session.state = state
      change()
    }
    const timer = setTimeout(() => killTree(child), patience.all)
    timer.unref()
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      session.text = (session.text + chunk).slice(-20_000)
      change()
    })
    child.on('error', () => end('failed'))
    child.on('close', (code) => end(code === 0 ? 'done' : 'failed'))
    return session
  }

  /** Waits until `find` returns something. Undefined when the program has ended or time has run out. */
  async function until(session, find, time) {
    const late = Promise.withResolvers()
    const timer = setTimeout(late.resolve, time, true)
    try {
      for (;;) {
        const found = find(stripVTControlCharacters(session.text))
        if (found || session.state !== 'waiting') return found
        if (await Promise.race([session.changed.promise, late.promise])) return undefined
      }
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    /** Starts over; the previous link stops working. */
    async start() {
      if (current?.state === 'waiting') killTree(current.child)
      const session = (current = open())
      const found = await until(session, (text) => {
        // Trailing whitespace means the link has arrived in full.
        const url = text.match(/https:\/\/\S+(?=\s)/)?.[0]
        const code = shows && text.match(shows)?.[0]
        return url && (!shows || code) ? { url, code } : undefined
      }, patience.link)
      if (found) return { url: found.url, code: found.code ?? null }
      killTree(session.child)
      throw new ChatError('network', `${name} gave no sign-in link. Try again.`)
    },

    /** `waiting`, `done`, `failed`, or `none` when nobody has signed in yet. */
    state: () => current?.state ?? 'none',

    /** The code from the provider's page. Finishes only once the program accepts it. */
    async enter(/** @type {unknown} */ text) {
      const code = String(text ?? '').trim()
      const session = current
      if (session?.state !== 'waiting') throw failed('This sign-in has already ended. Start again.')
      if (!/^[\x21-\x7e]{4,4000}$/.test(code)) throw failed('This does not look like a code from the sign-in page.')
      session.text = ''
      session.child.stdin.write(`${code}\n`)
      // The program rejects an incomplete code right away and waits for another.
      const again = await until(session, (now) => /full code|copy all/i.test(now), patience.code)
      if (session.state === 'done') return
      if (again) throw failed('This is not the whole code. Copy all of it, including the # in the middle.')
      if (session.state === 'waiting') throw new ChatError('network', 'The provider did not respond in time. Try again.')
      throw failed('The code was not accepted. Start signing in again.')
    },
  }
}
