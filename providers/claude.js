// Subskrypcja Claude przez oficjalne, niezmodyfikowane Claude Code (`claude -p`).
// Loguje się samo `claude`; regulamin Anthropic zabrania aplikacjom oferowania logowania Claude.ai
// i pośredniczenia w danych logowania, więc Meldbot tylko podaje polecenie.
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { ChatError } from '../core/ports.js'
import { createConsent } from './consent.js'
import { COMPUTER, findCommand, killTree, output, run, shared, signedOut } from './process.js'
import { toParts } from './transcript.js'

const LOGIN = 'claude auth login'
const models = [
  { value: 'sonnet', name: 'Claude Sonnet' },
  { value: 'opus', name: 'Claude Opus' },
  { value: 'haiku', name: 'Claude Haiku' },
]

const SHELL = process.platform === 'win32' ? 'PowerShell' : 'Bash'
// Bez wtyczek i ustawień użytkownika.
const OPTIONS = [
  '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  // Potwierdza, od którego miejsca odpowiedź uwzględnia dopisaną wiadomość.
  '--replay-user-messages',
  '--permission-mode', 'default',
  // Pytania o zgodę przychodzą na stdout. Reguła `ask` obejmuje też polecenia, które Claude uznaje za bezpieczne.
  // Proces kończy się z odpowiedzią, więc polecenia w tle nie miałyby kiedy się skończyć.
  '--permission-prompt-tool', 'stdio',
  '--settings', JSON.stringify({ permissions: { ask: [SHELL] }, env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' } }),
  '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
]

/** Wyszukiwarka i polecenia na tym komputerze, każde za zgodą, albo swobodna praca na osobnym komputerze agentów. */
const toolsFor = (computer) =>
  computer
    ? ['--tools', 'WebSearch', '--allowedTools', `WebSearch,mcp__${COMPUTER}`, '--mcp-config', JSON.stringify({ mcpServers: { [COMPUTER]: { type: 'http', url: computer } } })]
    : ['--tools', `WebSearch,${SHELL}`, '--allowedTools', 'WebSearch']

// Na `/usage` odpowiada sam program, bez pytania modelu, więc niczego to nie zużywa.
const USAGE = [
  '-p', '/usage', '--output-format', 'stream-json', '--verbose', '--tools', '',
  '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence',
]
const WINDOWS = { session: 'fiveHour', weekly_all: 'weekly' }

/** @returns {import('../core/ports.js').Provider} */
export function createClaude({ folder, ask, computer, login = LOGIN, command = () => findCommand('claude'), before = [] }) {
  const program = (args) => ({ label: 'Claude', command, args: [...before, ...args], folder })
  const start = (args) => run(program(args))
  // Limity z raportu `/usage`, a gdy starszy program go nie zna, z ostatnich odpowiedzi.
  const windows = new Map()
  let blockedUntil = 0
  function record(info) {
    const rejected = info.status === 'rejected' && !info.isUsingOverage
    const resetsAt = Number(info.resetsAt) || undefined
    const key = info.rateLimitType === 'five_hour' ? 'fiveHour' : info.rateLimitType === 'seven_day' ? 'weekly' : null
    if (key && (rejected || Number.isFinite(info.utilization))) {
      windows.set(key, { used: rejected ? 100 : Math.round(info.utilization * 100), resetsAt })
    }
    if (rejected) {
      blockedUntil = resetsAt ?? Date.now() / 1000 + 300
      throw new ChatError('limit', 'Claude: wyczerpano limit. Sprawdź subskrypcję na górnym pasku.')
    }
    if (info.status === 'allowed' || info.status === 'allowed_warning') blockedUntil = 0
  }

  const check = shared(async () => {
    const events = (await output(program(USAGE))).split('\n').map(parse)
    const report = events.find((event) => event?.usage_report)?.usage_report
    for (const { kind, percent, resets_at: resets } of report?.rate_limits?.limits ?? []) {
      if (!WINDOWS[kind] || !Number.isFinite(percent)) continue
      windows.set(WINDOWS[kind], { used: Math.round(percent), resetsAt: resets ? Date.parse(resets) / 1000 : undefined })
    }
  })

  return {
    id: 'claude',
    label: 'Claude',
    via: 'Claude Code',
    login,
    install: 'https://code.claude.com/docs/en/setup',
    note: computer
      ? 'Odpowiedzi zużywają limity Twojego konta. Agent pracuje na własnym komputerze i nie pyta tam o zgodę.'
      : 'Odpowiedzi zużywają limity Twojego konta. Przed każdym poleceniem na komputerze agent pyta o zgodę.',
    fields: [{ name: 'model', label: 'Model', type: 'select', default: 'sonnet' }],

    async limits() {
      await check()
      const now = Date.now() / 1000
      const quota = Object.fromEntries([...windows].filter(([, value]) => !value.resetsAt || value.resetsAt > now))
      return { ...quota, rejected: blockedUntil > now }
    },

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
      if (!account.loggedIn) throw signedOut('Claude', login)
      const plan = account.subscriptionType ?? 'klucz API'
      return { plan: plan[0].toUpperCase() + plan.slice(1), fields: { model: { value: 'sonnet', options: models } } }
    },

    async reply({ messages, think, instructions, onContext }, { model }, signal) {
      const child = start([...OPTIONS, ...toolsFor(computer), '--model', model, '--effort', think ? 'high' : 'low', '--system-prompt', instructions])
      return answer(child, messages, createConsent(ask), signal, onContext, record, login)
    },
  }
}

function answer(child, messages, consent, signal, onContext, record, login) {
  const kill = () => killTree(child)
  signal.addEventListener('abort', kill, { once: true })
  if (signal.aborted) kill()

  // Dopiski wysłane, ale jeszcze nieprzeczytane przez Claude; `now` przerywa pisanie.
  const waiting = new Map()
  // Rozpoczęte wyszukiwania. Gdy trwają, dopisek czeka na ich wynik, żeby nie przepadł.
  const tools = new Set()
  // Otwarte pytania o zgodę; dopisek może je unieważnić.
  const questions = new Map()
  const interrupted = () => [...waiting.values()].some(({ now }) => now)
  let open = true

  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`)
  async function askUser({ request_id: id, request }) {
    const question = new AbortController()
    questions.set(id, question)
    const stop = AbortSignal.any([signal, question.signal])
    const { tool_name: tool, input } = request
    const detail = typeof input?.command === 'string' ? input.command : JSON.stringify(input, null, 2)
    const allowed = request.subtype === 'can_use_tool' && (await consent({ title: `Claude: ${tool}`, detail }, stop).catch(() => false))
    questions.delete(id)
    if (stop.aborted) return
    const response = allowed ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'Użytkownik nie wyraził zgody.' }
    send({ type: 'control_response', response: { subtype: 'success', request_id: id, response } })
  }
  const say = (messages, extra) => {
    const content = toParts(messages).map(({ text, image }) =>
      image
        ? { type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } }
        : { type: 'text', text },
    )
    send({ type: 'user', message: { role: 'user', content }, ...extra })
  }
  say(messages)

  async function* read() {
    let lastMessage
    let result
    let problem
    let text = ''
    try {
      for await (const line of createInterface({ input: child.stdout })) {
        const event = parse(line)
        if (event?.type === 'rate_limit_event' && event.rate_limit_info) record(event.rate_limit_info)
        if (event?.error === 'rate_limit' || (event?.subtype === 'api_retry' && event.error_status === 429)) {
          record({ status: 'rejected' })
        }
        if (event?.type === 'control_request') void askUser(event)
        if (event?.type === 'control_cancel_request') questions.get(event.request_id)?.abort()
        const content = Array.isArray(event?.message?.content) ? event.message.content : []
        if (event?.type === 'assistant') {
          if (event.message?.usage) lastMessage = event.message
          problem = event.error ?? problem
          for (const block of content) {
            // Przerwana odpowiedź przychodzi urwana w pół zdania, więc ją pomijamy.
            if (block.type === 'text' && !interrupted()) text += block.text
            if (block.type !== 'tool_use') continue
            tools.add(block.id)
            if (text.trim()) {
              yield text
              yield { step: true }
            }
            text = ''
          }
        }
        if (event?.type === 'user') {
          for (const block of content) if (block.type === 'tool_result') tools.delete(block.tool_use_id)
          if (waiting.has(event.uuid)) {
            if (text) yield text
            text = ''
            yield { steered: waiting.get(event.uuid).id }
            waiting.delete(event.uuid)
          }
        }
        if (event?.type === 'result') {
          tools.clear()
          // Nieprzeczytany dopisek zaczyna następną turę w tym samym procesie.
          if (waiting.size > 0 && !event.is_error && event.subtype === 'success') continue
          result = event
          break
        }
      }
    } finally {
      open = false
      for (const question of questions.values()) question.abort()
      signal.removeEventListener('abort', kill)
      kill()
    }
    if (signal.aborted) return
    if (!result) throw new ChatError('model', 'Claude zakończył pracę bez odpowiedzi. Ponów.')
    if (result.is_error || result.subtype !== 'success') {
      if (problem === 'authentication_failed') throw signedOut('Claude', login)
      throw new ChatError(problem === 'rate_limit' ? 'limit' : 'model', `Claude: ${result.result || 'nieznany błąd'}`)
    }
    // result.usage sumuje też wcześniejsze wywołania narzędzi.
    const usage = lastMessage?.usage
    const limit = result.modelUsage?.[lastMessage?.model]?.contextWindow
    if (usage && limit) {
      const used = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + usage.output_tokens
      onContext?.(used, limit)
    }
    yield text || result.result
  }

  return {
    [Symbol.asyncIterator]: read,
    steer(message) {
      if (!open) return
      const uuid = randomUUID()
      const now = tools.size === 0
      waiting.set(uuid, { id: message.id, now })
      say([message], { uuid, priority: now ? 'now' : 'next' })
    },
  }
}

function parse(line) {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}
