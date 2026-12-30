// A ChatGPT subscription through the official `codex app-server`, meant for embedding in other apps.
// `codex` signs in by itself; Meldbot does not read its tokens.
import { createChannel } from '../core/channel.js'
import { ChatError } from '../core/ports.js'
import { action, describeTool, inputOf, isRoutine, resultOf } from './actions.js'
import { createConsent } from './consent.js'
import { COMPUTER, computerOf, createConnection, findCommand, localApps, signedOut, TEAM } from './process.js'
import { toParts } from './transcript.js'

const LOGIN = 'codex login'
// Search and commands, each with permission. No plugins, browser or computer control.
// No `unified_exec_tty`, because Codex would type further commands into an already running program without asking.
// `code_mode_host` must stay enabled: search works through it. By itself it has no access to files or the network.
const DISABLED = [
  'unified_exec_tty', 'view_image', 'apps', 'plugins', 'hooks', 'multi_agent',
  'browser_use', 'browser_use_external', 'computer_use',
]
/** With a separate computer for agents there are no commands on the one Meldbot runs on. */
const argsFor = (computer) =>
  ['app-server', ...[...DISABLED, ...(computer ? ['shell_tool', 'unified_exec'] : [])].flatMap((feature) => ['--disable', feature])]
const toInput = (messages) =>
  toParts(messages).map(({ text, image }) => (image ? { type: 'image', url: image.url } : { type: 'text', text, text_elements: [] }))
/** A piece of work from Codex as an action; null for what is not one, e.g. a message. */
function describeItem({ type, command, query, changes, server, tool, arguments: input }) {
  if (type === 'commandExecution') return action('command', command)
  if (type === 'webSearch') return action('search', query)
  if (type === 'fileChange') return action('files', changes?.map(({ path }) => path).join(', '))
  if (type === 'imageGeneration') return action('make_image', '')
  return type === 'mcpToolCall' ? describeTool(`${server}__${tool}`, input) : null
}
function contentOf({ type, command, query, changes, server, tool, arguments: input, aggregatedOutput, exitCode, result, error, revisedPrompt }) {
  if (type === 'commandExecution') return { input: command, result: [aggregatedOutput, exitCode ? `exit code ${exitCode}` : ''].filter(Boolean).join('\n') }
  if (type === 'webSearch') return { input: query }
  if (type === 'fileChange') return { input: changes?.map(({ path, diff }) => [path, diff].filter(Boolean).join('\n')).join('\n\n') }
  if (type === 'imageGeneration') return { input: revisedPrompt }
  const name = `mcp__${server}__${tool}`
  return { input: inputOf(name, input), result: resultOf(name, result?.content ?? error?.message ?? '') }
}
const sameCall = (item, { tool_name: tool, tool_params: input }) => item.tool === tool && JSON.stringify(item.arguments ?? {}) === JSON.stringify(input ?? {})
const USABLE_SHARE = 0.95
const COMPACT_SHARE = 0.9
const compactsAt = (usable) => Math.round(usable / USABLE_SHARE * COMPACT_SHARE)
const LIMITS = new Set(['usageLimitExceeded', 'rateLimitExceeded', 'sessionBudgetExceeded'])

/** @returns {import('../core/ports.js').Provider & {stop(): void}} */
export function createChatGPT({
  folder,
  ask,
  computer,
  login = LOGIN,
  command = () => findCommand('codex', [localApps('Programs', 'OpenAI', 'Codex', 'bin')]),
  before = [],
}) {
  const turns = new Map()

  /** Asks about a command or a file change. Other requests are not supported, so Codex gets a refusal. */
  async function askUser(method, params) {
    const { threadId, itemId, command, cwd, reason } = params
    if (method === 'mcpServer/elicitation/request') return askForTool(params)
    const kind = { 'item/commandExecution/requestApproval': 'command', 'item/fileChange/requestApproval': 'file changes' }[method]
    if (!kind) return undefined
    const turn = turns.get(threadId)
    if (!turn || turn.signal.aborted) return { decision: 'cancel' }
    if (computer) return { decision: 'decline' }
    const changes = turn.changes.get(itemId)?.map(({ path, diff }) => `${path}\n${diff}`)
    const detail = [reason, command, ...(changes ?? []), cwd && `Folder: ${cwd}`].filter(Boolean).join('\n\n')
    const allowed = await turn.consent({ title: `ChatGPT: ${kind}`, detail }, turn.signal, (state) => turn.report(itemId, state))
    return { decision: turn.signal.aborted ? 'cancel' : allowed ? 'accept' : 'decline' }
  }

  async function askForTool({ threadId, serverName, _meta: about }) {
    const reply = (action) => ({ action, content: null, _meta: null })
    const turn = turns.get(threadId)
    if (!turn || turn.signal.aborted) return reply('cancel')
    if (serverName !== COMPUTER || about?.codex_approval_kind !== 'mcp_tool_call') return reply('decline')
    const call = [...turn.calls.values()].find((item) => !item.asked && sameCall(item, about))
    if (call) call.asked = true
    const input = about.tool_params ?? {}
    const detail = typeof input.command === 'string' ? input.command : JSON.stringify(input, null, 2)
    const allowed = await turn.consent({ title: `ChatGPT: ${about.tool_name}`, detail, routine: isRoutine(`mcp__${COMPUTER}__${about.tool_name}`) }, turn.signal, (state) => call && turn.report(call.id, state))
    return reply(turn.signal.aborted ? 'cancel' : allowed ? 'accept' : 'decline')
  }

  const connection = createConnection({
    label: 'ChatGPT',
    command,
    args: [...before, ...argsFor(computer)],
    folder,
    async greet(link) {
      await link.call('initialize', {
        clientInfo: { name: 'meldbot', title: 'Meldbot', version: '1.0.0' },
        // Needed to close commands that outlived the reply.
        capabilities: { experimentalApi: true },
      })
      link.notify('initialized', {})
    },
    onNotify(method, params) {
      const turn = turns.get(params?.threadId)
      if (method === 'item/started' && params.item.type === 'fileChange') turn?.changes.set(params.item.id, params.item.changes)
      if (method === 'item/started') turn?.onStart(params.item)
      if (method === 'item/started') turn?.onWork(params.item, 'working')
      if (method === 'item/completed') {
        turn?.onWork(params.item, { failed: 'failed', declined: 'refused' }[params.item.status] ?? 'done')
        turn?.onItem(params.item)
      }
      if (method === 'thread/tokenUsage/updated') {
        const usage = params.tokenUsage
        turn?.onContext?.(usage?.last?.totalTokens, compactsAt(usage?.modelContextWindow), undefined, usage?.modelContextWindow)
      }
      if (method === 'turn/completed') turn?.done(params.turn)
    },
    onRequest: askUser,
  })

  async function connect() {
    const link = await connection.get()
    const { account } = await link.call('account/read', { refreshToken: false })
    if (!account) {
      // A running Codex does not notice a new sign-in, so the next attempt starts it afresh.
      connection.stop()
      throw signedOut('ChatGPT', login)
    }
    return { link, account }
  }

  /** The reply starts right away and a queue collects the events, because a follow-up can come at any moment. */
  function answer(link, threadId, messages, effort, signal, onContext, onAction, onPicture, quiet, guard, mark) {
    const out = createChannel()
    const { promise, resolve } = Promise.withResolvers()
    let held = null
    const release = (step) => {
      if (held) out.push(held)
      if (held && step) out.push({ step: true })
      held = null
    }
    turns.set(threadId, {
      signal,
      consent: quiet ? async () => false : createConsent(ask, guard),
      changes: new Map(),
      calls: new Map(),
      report: (id, state) => onAction?.({ id, state }),
      done: resolve,
      onContext,
      /** What was said before a tool call is a note. It goes out before the tool does its part, e.g. shows a picture. */
      onStart: (item) => (item.type === 'mcpToolCall' || describeItem(item)) && release(true),
      onWork(item, state) {
        const id = item.id ?? item.type
        if (item.type === 'mcpToolCall' && state === 'working') this.calls.set(id, { ...item })
        else this.calls.delete(id)
        const what = onAction && describeItem(item)
        if (!what) return
        onAction({ id, ...what, state, ...contentOf(item) })
        if (mark) out.push(mark(id))
      },
      onItem({ type, text, phase, clientId, result, revisedPrompt }) {
        // Not every model marks its commentary; then we recognize it by the work going on afterwards.
        if (type !== 'userMessage' && type !== 'reasoning') release(true)
        if (type === 'agentMessage') held = text
        if (type === 'imageGeneration' && result) onPicture?.({ name: (revisedPrompt || 'Image').slice(0, 200), data: Buffer.from(result, 'base64') })
        if (phase === 'commentary') release(true)
        if (type === 'userMessage' && clientId) {
          release(false)
          out.push({ steered: clientId })
        }
      },
    })
    const started = link.call('turn/start', { threadId, input: toInput(messages), effort })
    const interrupt = () =>
      void started.then(({ turn }) => link.call('turn/interrupt', { threadId, turnId: turn.id })).catch(() => {})
    signal.addEventListener('abort', interrupt, { once: true })
    if (signal.aborted) interrupt()

    async function finish() {
      await started
      const { status, error } = await Promise.race([promise, link.closed])
      if (signal.aborted) return
      if (status !== 'completed') {
        if (error?.codexErrorInfo === 'unauthorized') throw signedOut('ChatGPT', login)
        const code = LIMITS.has(error?.codexErrorInfo) ? 'limit' : 'model'
        throw new ChatError(code, `ChatGPT: ${error?.message ?? 'the reply was interrupted'}`)
      }
      release(false)
    }
    finish()
      .then(() => out.close(), out.close)
      .finally(() => {
        signal.removeEventListener('abort', interrupt)
        turns.delete(threadId)
        // A long command would keep running after the reply or a stop, and nobody would see it any more.
        link.call('thread/backgroundTerminals/clean', { threadId }).catch(() => {})
          .then(() => link.call('thread/unsubscribe', { threadId })).catch(() => {})
      })

    return {
      [Symbol.asyncIterator]: () => out[Symbol.asyncIterator](),
      steer(message) {
        // A refusal means the reply has just ended.
        started
          .then(({ turn }) =>
            link.call('turn/steer', { threadId, expectedTurnId: turn.id, clientUserMessageId: message.id, input: toInput([message]) }))
          .catch(() => {})
      },
    }
  }

  return {
    id: 'chatgpt',
    label: 'ChatGPT',
    via: 'Codex',
    login,
    install: 'https://learn.chatgpt.com/codex/cli',
    note: computer
      ? "Replies use up your account's limits. The agent works on its own computer and does not ask for permission there."
      : "Replies use up your account's limits. Without full access the agent asks for permission before running a command or changing a file.",
    fields: [{ name: 'model', label: 'Model', type: 'select' }, { name: 'effort', label: 'Effort', type: 'select', default: 'low', options: ['low', 'medium', 'high'] }],

    async limits() {
      const { link } = await connect()
      const { rateLimits, rateLimitsByLimitId } = await link.call('account/rateLimits/read')
      const limits = rateLimitsByLimitId?.codex ?? rateLimits
      const quota = {}
      for (const window of [limits?.primary, limits?.secondary]) {
        if (!Number.isFinite(window?.usedPercent)) continue
        const key = window.windowDurationMins === 300 ? 'fiveHour' : window.windowDurationMins === 10080 ? 'weekly' : null
        if (key) quota[key] = { used: window.usedPercent, resetsAt: window.resetsAt }
      }
      return quota
    },

    async describe() {
      const { link, account } = await connect()
      const { data } = await link.call('model/list', { limit: 100 })
      const visible = data.filter(({ hidden }) => !hidden)
      const plan = account.type === 'chatgpt' ? account.planType : 'API key'
      return {
        plan: plan[0].toUpperCase() + plan.slice(1),
        fields: {
          model: {
            value: (visible.find(({ isDefault }) => isDefault) ?? visible[0])?.model ?? '',
            options: visible.map(({ model, displayName }) => ({ value: model, name: displayName })),
          },
        },
      }
    },

    async reply({ place, messages, think, instructions, tools, guard, mark, onContext, onAction, onPicture, quiet }, { model, effort = 'low' }, signal) {
      const { link } = await connect()
      // MCP servers from the user's settings could act on their computer, so we turn them off.
      const { config } = await link.call('config/read', {})
      const servers = Object.keys(config.mcp_servers ?? {}).map((name) => [name, { enabled: false }])
      if (computer && !quiet) servers.push([COMPUTER, { url: computerOf(computer, place), default_tools_approval_mode: 'prompt', tool_timeout_sec: 620 }])
      // Another agent can work on its reply for long.
      if (tools) servers.push([TEAM, { url: tools.url, default_tools_approval_mode: 'approve', tool_timeout_sec: 1800 }])
      const { thread } = await link.call('thread/start', {
        cwd: folder,
        model: model || null,
        approvalPolicy: 'untrusted',
        approvalsReviewer: 'user',
        sandbox: 'read-only',
        ephemeral: true,
        baseInstructions: instructions,
        config: { project_doc_max_bytes: 0, web_search: quiet || guard?.strict ? 'disabled' : 'live', mcp_servers: Object.fromEntries(servers) },
      })
      return answer(link, thread.id, messages, think ? 'high' : effort, signal, onContext, onAction, onPicture, quiet, guard, mark)
    },

    stop: () => connection.stop(),
  }
}
