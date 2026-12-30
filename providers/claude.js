// A Claude subscription through the official, unmodified Claude Code (`claude -p`).
// `claude` signs in by itself; Anthropic's terms forbid apps to offer Claude.ai sign-in
// or to handle the credentials, so Meldbot only shows the command.
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { ChatError } from '../core/ports.js'
import { describeTool, inputOf, isRoutine, resultOf } from './actions.js'
import { createConsent } from './consent.js'
import { COMPUTER, computerOf, findCommand, killTree, output, run, shared, signedOut, TEAM } from './process.js'
import { LABELS, toBlocks, toParts } from './transcript.js'

const LOGIN = 'claude auth login'
const models = [
  { value: 'sonnet', name: 'Claude Sonnet' },
  { value: 'opus', name: 'Claude Opus' },
  { value: 'haiku', name: 'Claude Haiku' },
]

const COMPACT_WINDOW = 400_000
const COMPACT_RESERVE = 33_000
const compactsAt = (window) => Math.min(window, COMPACT_WINDOW) - COMPACT_RESERVE

const SHELL = process.platform === 'win32' ? 'PowerShell' : 'Bash'
// Without the user's plugins and settings.
const OPTIONS = [
  '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  // Confirms from which point the reply takes the added message into account.
  '--replay-user-messages',
  // Tells when a message is being written, so that a follow-up does not cut it off.
  '--include-partial-messages',
  '--permission-mode', 'default',
  // Permission requests arrive on stdout. The `ask` rule also covers commands Claude considers safe.
  // The process ends with the reply, so background commands would have no time to finish.
  '--permission-prompt-tool', 'stdio',
  '--settings', JSON.stringify({ permissions: { ask: [SHELL] }, env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(COMPACT_WINDOW) } }),
  '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
]

/** Holds the address of the agent's own tools. Whoever knows it can act as this agent, so it is not among the arguments. */
const TOOLS = 'TEAM_TOOLS'

/** Search and commands on this computer, or work on the agents' separate computer. Only Meldbot's own tools need no request, because they ask by themselves. */
function toolsFor(computer, team, browser) {
  const servers = Object.entries({ [COMPUTER]: computer, [TEAM]: team && `\${${TOOLS}}` }).filter(([, url]) => url)
  return [
    '--tools', computer ? `WebSearch${browser ? ',ToolSearch' : ''}` : `WebSearch,${SHELL}`,
    ...(team ? ['--allowedTools', `mcp__${TEAM}`] : []),
    ...(servers.length > 0 ? ['--mcp-config', JSON.stringify({ mcpServers: Object.fromEntries(servers.map(([name, url]) => [name, { type: 'http', url, ...(name === TEAM && { alwaysLoad: true }) }])) })] : []),
  ]
}

// `/usage` is answered by the program itself, without asking the model, so it uses nothing up.
const USAGE = [
  '-p', '/usage', '--output-format', 'stream-json', '--verbose', '--tools', '',
  '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence',
]
const WINDOWS = { session: 'fiveHour', weekly_all: 'weekly' }

/** @returns {import('../core/ports.js').Provider} */
export function createClaude({ folder, ask, computer, login = LOGIN, command = () => findCommand('claude'), before = [] }) {
  const program = (args, env) => ({ label: 'Claude', command, args: [...before, ...args], folder, env })
  const start = (args, env) => run(program(args, env))
  // Limits from the `/usage` report or, when an older program does not know it, from recent replies.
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
      throw new ChatError('limit', 'Claude: the limit is used up. Check the subscription in the top bar.')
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
    rereads: true,
    login,
    install: 'https://code.claude.com/docs/en/setup',
    note: computer
      ? "Replies use up your account's limits. The agent works on its own computer and does not ask for permission there."
      : "Replies use up your account's limits. Without full access the agent asks for permission before every command on the computer.",
    fields: [{ name: 'model', label: 'Model', type: 'select', default: 'sonnet' }, { name: 'effort', label: 'Effort', type: 'select', default: 'low', options: ['low', 'medium', 'high'] }],

    async limits() {
      await check()
      const now = Date.now() / 1000
      const quota = Object.fromEntries([...windows].filter(([, value]) => !value.resetsAt || value.resetsAt > now))
      return { ...quota, rejected: blockedUntil > now }
    },

    async describe() {
      const text = await output(program(['auth', 'status']))
      let account = {}
      try {
        account = JSON.parse(text)
      } catch {
        // Without a readable answer the account is treated as signed out.
      }
      if (!account.loggedIn) throw signedOut('Claude', login)
      const plan = account.subscriptionType ?? 'API key'
      return { plan: plan[0].toUpperCase() + plan.slice(1), fields: { model: { value: 'sonnet', options: models } } }
    },

    async reply({ place, messages, reminder, think, instructions, tools, guard, mark, onContext, onUsage, onAction, quiet }, { model, effort = 'low' }, signal) {
      const child = start([...OPTIONS, ...(quiet ? ['--tools', ''] : toolsFor(computer && computerOf(computer, place), tools?.url, place?.browser !== false)), '--model', model, '--effort', think ? 'high' : effort, '--system-prompt', quiet ? instructions : `${instructions}\n${LABELS}`], tools && { [TOOLS]: tools.url })
      return answer(child, quiet ? toParts(messages) : toBlocks(messages, reminder), createConsent(ask, guard), signal, onContext, onUsage, record, login, onAction, mark)
    },
  }
}

function answer(child, chat, consent, signal, onContext, onUsage, record, login, onAction, mark) {
  child.on('error', () => {})
  const kill = () => killTree(child)
  signal.addEventListener('abort', kill, { once: true })
  if (signal.aborted) kill()

  // Follow-ups sent but not yet read by Claude; `now` interrupts the work.
  const waiting = new Map()
  // Searches in progress. While they last, a follow-up waits for their result so that it is not lost.
  const tools = new Map()
  // Open permission requests; a follow-up can invalidate them.
  const questions = new Map()
  const interrupted = () => [...waiting.values()].some(({ now }) => now)
  let open = true
  /** The text block Claude is on: `whole` once all of it has been written, although it has not arrived yet. */
  let writing

  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`)
  async function askUser({ request_id: id, request }) {
    const question = new AbortController()
    questions.set(id, question)
    const stop = AbortSignal.any([signal, question.signal])
    const { tool_name: tool, tool_use_id: use, input } = request
    const report = (state) => tools.has(use) && describeTool(tool, input) && onAction?.({ id: use, state })
    const detail = typeof input?.command === 'string' ? input.command : JSON.stringify(input, null, 2)
    const allowed = request.subtype === 'can_use_tool' && (await consent({ title: `Claude: ${tool.split('__').at(-1)}`, detail, routine: isRoutine(String(tool)) }, stop, report).catch(() => false))
    questions.delete(id)
    if (stop.aborted) return
    const response = allowed ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'The user did not give permission.' }
    send({ type: 'control_response', response: { subtype: 'success', request_id: id, response } })
  }
  const say = (parts, extra) => {
    const content = parts.map(({ text, image }) =>
      image
        ? { type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } }
        : { type: 'text', text },
    )
    send({ type: 'user', message: { role: 'user', content }, ...extra })
  }
  say(chat)

  async function* read() {
    let lastMessage
    const calls = new Set()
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
        if (event?.type === 'stream_event' && !event.parent_tool_use_id) {
          const { type, content_block: block } = event.event ?? {}
          if (type === 'content_block_start') writing = block?.type === 'text' ? { whole: false } : undefined
          if (type === 'content_block_stop' && writing) writing.whole = true
        }
        const content = Array.isArray(event?.message?.content) ? event.message.content : []
        if (event?.type === 'assistant') {
          if (event.message?.usage) lastMessage = event.message
          if (event.message?.id) calls.add(event.message.id)
          problem = event.error ?? problem
          for (const block of content) {
            // An interrupted reply arrives cut off mid-sentence, so we skip it.
            if (block.type === 'text') {
              if (!interrupted() || writing?.whole) text += block.text
              writing = undefined
            }
            if (block.type !== 'tool_use') continue
            tools.set(block.id, block.name)
            const what = describeTool(block.name, block.input)
            if (what) onAction?.({ id: block.id, ...what, state: 'working', input: inputOf(block.name, block.input) })
            if (text.trim()) {
              yield text
              yield { step: true }
            }
            text = ''
            if (what && mark) yield mark(block.id)
          }
        }
        if (event?.type === 'user') {
          for (const block of content) {
            if (block.type !== 'tool_result') continue
            const name = tools.get(block.tool_use_id) ?? ''
            tools.delete(block.tool_use_id)
            onAction?.({ id: block.tool_use_id, state: block.is_error ? 'failed' : 'done', result: resultOf(name, block.content) })
          }
          if (waiting.has(event.uuid)) {
            if (text) yield text
            text = ''
            yield { steered: waiting.get(event.uuid).id }
            waiting.delete(event.uuid)
          }
        }
        if (event?.type === 'result') {
          tools.clear()
          writing = undefined
          // An unread follow-up starts the next turn in the same process.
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
    if (result?.modelUsage) onUsage?.(spentOf(result.modelUsage, calls.size))
    if (signal.aborted) return
    if (!result) throw new ChatError('model', 'Claude finished without a reply. Try again.')
    if (result.is_error || result.subtype !== 'success') {
      if (problem === 'authentication_failed') throw signedOut('Claude', login)
      throw new ChatError(problem === 'rate_limit' ? 'limit' : 'model', `Claude: ${result.result || 'unknown error'}`)
    }
    // result.usage also adds up earlier tool calls.
    const usage = lastMessage?.usage
    const window = result.modelUsage?.[lastMessage?.model]?.contextWindow
    if (usage && window) {
      const used = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + usage.output_tokens
      onContext?.(used, compactsAt(window), lastMessage.model, window)
    }
    yield text || result.result
  }

  return {
    [Symbol.asyncIterator]: read,
    steer(message) {
      if (!open) return
      const uuid = randomUUID()
      const now = tools.size === 0 && !writing
      waiting.set(uuid, { id: message.id, now })
      say(toParts([message]), { uuid, priority: now ? 'now' : 'next' })
    },
  }
}

function spentOf(models, calls) {
  const sum = (field) => Object.values(models).reduce((all, model) => all + (model[field] ?? 0), 0)
  return { calls, input: sum('inputTokens'), saved: sum('cacheCreationInputTokens'), reused: sum('cacheReadInputTokens'), output: sum('outputTokens') }
}

function parse(line) {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}
