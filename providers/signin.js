// Logowanie do kont na serwerze w kontenerze: program dostawcy podaje link, użytkownik loguje się u siebie w przeglądarce,
// a kod ze strony wraca do programu. Hasła do konta Meldbot nie widzi, a kodu nie zapisuje.
import { stripVTControlCharacters } from 'node:util'
import { ChatError } from '../core/ports.js'
import { PROGRAMS } from './programs.js'
import { killTree, run } from './process.js'

const PATIENCE = { link: 20_000, code: 45_000, all: 15 * 60_000 }
const failed = (text) => new ChatError('invalid', text)

/**
 * @param {string} id konto z `PROGRAMS`
 * @param {{folder: string, launch?: () => import('node:child_process').ChildProcess, patience?: typeof PATIENCE}} options
 */
export function createSignIn(id, { folder, launch, patience = PATIENCE }) {
  const { name, shows, login } = PROGRAMS[id]
  // Programy piszą na oba wyjścia, a `run` czyta tylko jedno.
  launch ??= () => run({ label: name, command: () => '/bin/bash', args: ['-c', `exec 2>&1; exec ${login}`], folder })
  /** Trwające albo ostatnie logowanie; jedno na konto, wspólne dla wszystkich urządzeń. */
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

  /** Czeka, aż `find` coś zwróci. Undefined, gdy program się skończył albo minął czas. */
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
    /** Zaczyna od nowa; poprzedni link przestaje działać. */
    async start() {
      if (current?.state === 'waiting') killTree(current.child)
      const session = (current = open())
      const found = await until(session, (text) => {
        // Biały znak na końcu znaczy, że link przyszedł w całości.
        const url = text.match(/https:\/\/\S+(?=\s)/)?.[0]
        const code = shows && text.match(shows)?.[0]
        return url && (!shows || code) ? { url, code } : undefined
      }, patience.link)
      if (found) return { url: found.url, code: found.code ?? null }
      killTree(session.child)
      throw new ChatError('network', `Program ${name} nie podał linku do logowania. Spróbuj ponownie.`)
    },

    /** `waiting`, `done`, `failed` albo `none`, gdy nikt się jeszcze nie logował. */
    state: () => current?.state ?? 'none',

    /** Kod ze strony dostawcy. Kończy się dopiero, gdy program go przyjmie. */
    async enter(/** @type {unknown} */ text) {
      const code = String(text ?? '').trim()
      const session = current
      if (session?.state !== 'waiting') throw failed('To logowanie już się skończyło. Zacznij od nowa.')
      if (!/^[\x21-\x7e]{4,4000}$/.test(code)) throw failed('To nie wygląda na kod ze strony logowania.')
      session.text = ''
      session.child.stdin.write(`${code}\n`)
      // Niepełny kod program odrzuca od razu i czeka na następny.
      const again = await until(session, (now) => /full code|copy all/i.test(now), patience.code)
      if (session.state === 'done') return
      if (again) throw failed('To nie jest cały kod. Skopiuj go w całości, razem ze znakiem # w środku.')
      if (session.state === 'waiting') throw new ChatError('network', 'Dostawca nie odpowiedział na czas. Spróbuj ponownie.')
      throw failed('Kod nie został przyjęty. Zacznij logowanie od nowa.')
    },
  }
}
