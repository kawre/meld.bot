// Subskrypcja Claude przez oficjalne, niezmodyfikowane Claude Code (`claude -p`).
// Loguje się samo `claude`; regulamin Anthropic zabrania aplikacjom oferowania logowania Claude.ai
// i pośredniczenia w danych logowania, więc Meldbot tylko podaje polecenie.
import { createInterface } from 'node:readline'
import { ChatError } from '../core/ports.js'
import { findCommand, run, signedOut } from './process.js'
import { toParts } from './transcript.js'

const LOGIN = 'claude auth login'
const models = [
  { value: 'sonnet', name: 'Claude Sonnet' },
  { value: 'opus', name: 'Claude Opus' },
  { value: 'haiku', name: 'Claude Haiku' },
]

// Sam czat: z narzędzi tylko wyszukiwarka, bez plików, poleceń, wtyczek i ustawień użytkownika.
const CHAT_ONLY = [
  '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  '--tools', 'WebSearch', '--allowedTools', 'WebSearch', '--permission-mode', 'default',
  '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
]

/** @returns {import('../core/ports.js').Provider} */
export function createClaude({ folder, command = () => findCommand('claude'), before = [] }) {
  const start = (args) => run({ label: 'Claude', command, args: [...before, ...args], folder })

  return {
    id: 'claude',
    label: 'Claude',
    via: 'Claude Code',
    login: LOGIN,
    install: 'https://code.claude.com/docs/en/setup',
    note: 'Odpowiedzi zużywają limity Twojego konta. To sam czat z wyszukiwarką, bez dostępu do plików i poleceń.',
    fields: [{ name: 'model', label: 'Model', type: 'select', default: 'sonnet' }],

    async describe() {
      const child = start(['auth', 'status'])
      child.stdin.end()
      let output = ''
      for await (const chunk of child.stdout) output += chunk
      let account = {}
      try {
        account = JSON.parse(output)
      } catch {
        // Bez czytelnej odpowiedzi traktujemy konto jak niezalogowane.
      }
      if (!account.loggedIn) throw signedOut('Claude', LOGIN)
      const plan = account.subscriptionType ?? 'klucz API'
      return { plan: plan[0].toUpperCase() + plan.slice(1), fields: { model: { value: 'sonnet', options: models } } }
    },

    async reply({ messages, think, instructions }, { model }, signal) {
      const child = start([...CHAT_ONLY, '--model', model, '--effort', think ? 'high' : 'low', '--system-prompt', instructions])
      return answer(child, messages, signal)
    },
  }
}

async function* answer(child, messages, signal) {
  const kill = () => child.kill()
  signal.addEventListener('abort', kill, { once: true })
  if (signal.aborted) kill()
  const content = toParts(messages).map(({ text, image }) =>
    image
      ? { type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } }
      : { type: 'text', text },
  )
  child.stdin.end(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`)

  let result
  let problem
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      const event = parse(line)
      if (event?.type === 'assistant') problem = event.error ?? problem
      if (event?.type === 'result') result = event
    }
  } finally {
    signal.removeEventListener('abort', kill)
    kill()
  }
  if (signal.aborted) return
  if (!result) throw new ChatError('model', 'Claude zakończył pracę bez odpowiedzi. Ponów.')
  if (result.is_error || result.subtype !== 'success') {
    if (problem === 'authentication_failed') throw signedOut('Claude', LOGIN)
    throw new ChatError(problem === 'rate_limit' ? 'limit' : 'model', `Claude: ${result.result || 'nieznany błąd'}`)
  }
  yield result.result
}

function parse(line) {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}
