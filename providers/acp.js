// A provider based on the Agent Client Protocol: runs an agent signed in to the user's account
// and talks to it over stdin/stdout. Another subscription with an ACP agent is just new configuration.
import { createHash } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createChannel } from '../core/channel.js'
import { SHOW_CHOICE } from '../core/choice.js'
import { withoutEnding } from '../core/ending.js'
import { ChatError } from '../core/ports.js'
import { action, describeTool, inputOf, resultOf } from './actions.js'
import { createConsent } from './consent.js'
import { createGallery } from './gallery.js'
import { COMPUTER, computerOf, createConnection, signedOut, TEAM } from './process.js'
import { toParts } from './transcript.js'

const RULES = 'This is a chat window, not an editor: answer ordinary questions right away, without plans and without creating files.'
const ON_DEMAND = "Your tools from Meldbot, among them every tool named in these instructions, come from the MCP servers whose names start with meldbot_. You have them even when they are not among the tools you can call directly: such a tool is loaded on demand, so find it under its server in <mcp_servers>, read its schema file and run it with call_mcp_tool. Never tell the user that you have no access to a tool before you have looked there."
const UNSAID = {
  blocked: 'Meldbot blocked a tool in this reply by its own rule. The user was not asked and refused nothing, so never say that they gave no permission. If the task is not finished, go on with the tools of the MCP servers whose names start with meldbot_, and do not try the blocked tool again.',
  refused: 'The user was asked about an action in this reply and did not allow it. Do not try it again, also not in another way.',
  words: "Your reply ended without a word to the user. End it with a short answer in the language of the user's last message: what is done, what is not and why. Do not mention this note.",
}
const AUTH_REQUIRED = -32000

/**
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.label
 * @param {string} [options.note]
 * @param {string} options.via name of the agent's program
 * @param {string} options.login sign-in command
 * @param {string} options.install installation page
 * @param {() => string | null} options.command path to the agent, null when there is none
 * @param {string[]} options.args
 * @param {string} options.folder the agent's separate working folder
 * @param {(greeting: object, instructions: string) => object | undefined} [options.system] the `_meta` of a session that carries the instructions, when the program can take them this way
 * @param {import('./consent.js').Ask} options.ask permission request
 * @param {string} [options.computer] address of the tools of the agents' separate computer
 * @param {(session: object) => string | undefined} [options.planOf] name of the account's plan
 * @param {(window: number, model: string) => number} [options.compactsAt] where the program compacts the context of this model, when that is before its window is full
 * @param {(session: string) => string} [options.picturesOf] the folder where the agent leaves pictures it makes in a session
 * @returns {import('../core/ports.js').Provider & {stop(): void}}
 */
export function createAcpProvider({ id, label, via, login, install, note, command, args, folder, ask, computer, planOf, system, picturesOf, compactsAt = (window) => window, maxSessions = 32 }) {
  // The agent remembers the chat itself; `seen` says whether that matches what the window shows.
  const sessions = new Map()
  const turns = new Map()
  const listeners = new Map()

  /**
   * The separate computer as a tool server. All sessions share one process, and `agy` renames a second server
   * with the same name and another address, so each address has a name of its own.
   */
  function computerFor(place) {
    if (!computer) return undefined
    const url = computerOf(computer, place)
    return serverAt(url, url === computer ? COMPUTER : named(COMPUTER, url))
  }
  /** The agent's own tools: Meldbot's, which ask by themselves, and those of its separate computer. */
  const isOwn = (toolCall, names, kind) =>
    names.some((name) => name.startsWith(kind) && (isOnDemand(toolCall) ? toolCall.rawInput?.ServerName === name : kind === TEAM && isDirect(toolCall, name)))

  /** Meldbot's tools of another agent. All sessions share one process, so the program could reach them; not even the user can allow that. */
  const isForeign = (toolCall, names) =>
    !isOwn(toolCall, names, TEAM) && (isOnDemand(toolCall) ? String(toolCall.rawInput?.ServerName).includes(TEAM) : isDirect(toolCall) && toolCall.name.includes(TEAM))

  async function askUser({ sessionId, toolCall, options }) {
    const turn = turns.get(sessionId)
    const cancelled = { outcome: { outcome: 'cancelled' } }
    if (!turn || turn.signal.aborted) return cancelled
    turn.pause()
    const { signal } = turn
    if (signal.aborted) return cancelled
    const detail = toolCall?.rawInput ? JSON.stringify(toolCall.rawInput, null, 2) : ''
    // With a separate computer, the agent gets nothing on the one Meldbot runs on.
    const request = { title: `${label}: ${toolCall?.title ?? toolCall?.rawInput?.ToolName ?? 'unknown action'}`, detail }
    const routine = isOwn(toolCall, turn.tools, COMPUTER)
    const own = isOwn(toolCall, turn.tools, TEAM)
    const blocked = !own && !routine && (Boolean(computer) || isForeign(toolCall, turn.tools))
    const allowed = own || !blocked && await turn.consent({ ...request, routine }, signal, (state) => turn.report(toolCall, state))
    if (signal.aborted) return cancelled
    if (!allowed) turn[blocked ? 'blocked' : 'refused'] = true
    if (allowed && isChoice(toolCall)) turn.chose = true
    const option = options.find(({ kind }) => kind === (allowed ? 'allow_once' : 'reject_once'))
    return option ? { outcome: { outcome: 'selected', optionId: option.optionId } } : cancelled
  }

  const connection = createConnection({
    label,
    command,
    args,
    folder,
    greet: async (link) => {
      link.greeting = await link.call('initialize', {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: 'meldbot', title: 'Meldbot', version: '1.0.0' },
      })
    },
    onNotify: (method, params) => method === 'session/update' && listeners.get(params.sessionId)?.(params.update),
    // We do not give the agent files or a terminal through Meldbot.
    onRequest: async (method, params) => (method === 'session/request_permission' ? askUser(params) : undefined),
  })

  const open = (link, cwd = folder, servers = [computerFor()].filter(Boolean), meta) =>
    link.call('session/new', { cwd, mcpServers: servers, ...(meta && { _meta: meta }) }).catch((error) => {
      if (error.rpc !== AUTH_REQUIRED) throw error
      // The next attempt starts the agent afresh, with the new sign-in.
      connection.stop()
      throw signedOut(label, login)
    })
  const close = (link, sessionId) => void link.call('session/close', { sessionId }).catch(() => {})
  const optionOf = (options, category) => options?.find((option) => option.category === category)

  function modelOf(session) {
    const model = optionOf(session.options, 'model')
    return `${model?.currentValue ?? ''} ${model?.options?.find(({ value }) => value === model.currentValue)?.name ?? ''}`
  }

  /** Sets the model and thinking depth, if the agent offers them. */
  async function configure(link, session, model = '', effort) {
    const set = async (category, value) => {
      const option = optionOf(session.options, category)
      if (!value || !option || option.currentValue === value) return
      if (!option.options.some((item) => item.value === value)) return
      const result = await link.call('session/set_config_option', { sessionId: session.id, configId: option.id, value })
      session.options = result?.configOptions ?? session.options
    }
    // A mode that asks for permission, whatever is set in the agent itself.
    await set('mode', 'default')
    await set('model', model || session.model)
    await set('thought_level', effort)
  }

  /**
   * ACP has no way to add a message midway, and a second prompt next to the first can hang the agent.
   * So we interrupt the work and send the follow-up in the same session, with the whole context.
   * A message being written is finished first, so that it is not cut off mid-sentence.
   */
  function prompt(link, session, messages, opening, fresh, signal, onContext, onAction, onPicture, quiet, guard, mark) {
    const out = createChannel()
    const waiting = []
    const log = [...messages]
    let text = ''
    let part
    let open = true
    const turn = { signal, tools: session.tools, blocked: false, refused: false, chose: false, consent: quiet ? async () => false : createConsent(ask, guard), report, pause }

    const names = new Map()
    function tell(call, state) {
      const { toolCallId: id, rawInput, content, rawOutput } = call
      const what = describeCall(call)
      if (!what) return
      if (rawInput?.ServerName) names.set(id, `mcp__${rawInput.ServerName}__${rawInput.ToolName}`)
      const tool = names.get(id) ?? ''
      const given = rawInput?.ServerName ? rawInput.Arguments : rawInput?.command ?? rawInput?.CommandLine ?? rawInput
      const result = resultOf(tool, content ?? '') || (typeof rawOutput === 'string' ? resultOf(tool, rawOutput) : '')
      onAction({ id, ...what, state, ...(given !== undefined && { input: inputOf(tool, given) }), ...(result && { result }) })
      if (mark) out.push(mark(id))
    }
    function report(call, state) {
      if (onAction && call?.toolCallId) tell({ sessionUpdate: 'tool_call_update', ...call }, state)
    }
    const settle = (step) => {
      if (!text) return
      log.push({ role: 'assistant', text })
      if (step) out.push({ step: true })
      text = ''
    }
    /** The message being written is whole, so a waiting follow-up can interrupt the work now. */
    function pause() {
      settle(true)
      if (waiting.length > 0 && !turn.signal.aborted) cancel()
    }
    /** Shows what the agent has made since the last time. */
    const collect = async (patient) => {
      if (onPicture && session.gallery) for (const picture of await session.gallery.take(patient)) onPicture(picture)
    }
    const cancel = () => {
      turn.cut.abort()
      link.notify('session/cancel', { sessionId: session.id })
    }

    async function run() {
      let next = [...opening.map((text) => ({ text })), ...toParts(messages, fresh)]
      let reminded = false
      for (;;) {
        const cut = new AbortController()
        Object.assign(turn, { cut, signal: AbortSignal.any([signal, cut.signal]) })
        const { stopReason } = await link.call('session/prompt', { sessionId: session.id, prompt: next.map(toBlock) })
        const answered = text !== ''
        await collect(true)
        settle(false)
        if (waiting.length > 0 && !signal.aborted) {
          const added = waiting.splice(0)
          log.push(...added)
          for (const { id } of added) out.push({ steered: id })
          Object.assign(turn, { blocked: false, refused: false, chose: false })
          reminded = false
          next = added.flatMap((message) => toParts([message]))
          continue
        }
        const { blocked, refused, chose } = turn
        const silent = stopReason === 'end_turn' && !answered && !chose && !quiet && (blocked || refused)
        if (silent && !reminded && !signal.aborted) {
          reminded = true
          next = [{ text: [blocked && UNSAID.blocked, refused && UNSAID.refused, UNSAID.words].filter(Boolean).join(' ') }]
          continue
        }
        open = false
        session.seen = trace(log)
        if (stopReason === 'refusal') throw new ChatError('model', 'The model refused to answer.')
        if (stopReason !== 'end_turn') throw new ChatError('model', 'The reply was cut off because it reached the limit.')
        // After a refusal the agent may finish without a word.
        if (silent && refused) throw new ChatError('model', 'I did not do it, because I was not given permission.')
        return
      }
    }

    if (signal.aborted) {
      out.close()
      return out
    }
    turns.set(session.id, turn)
    listeners.set(session.id, (update) => {
      // Text from before a tool call, and every earlier message, are progress notes.
      if (update.sessionUpdate === 'usage_update') onContext?.(update.used, compactsAt(update.size, modelOf(session)), undefined, update.size)
      if (update.sessionUpdate === 'tool_call') pause()
      if (onAction && ['tool_call', 'tool_call_update'].includes(update.sessionUpdate)) tell(update, { completed: 'done', failed: 'failed' }[update.status] ?? 'working')
      if (update.sessionUpdate !== 'agent_message_chunk') return
      if (update.content?.type === 'image') onPicture?.({ name: 'Image', data: Buffer.from(update.content.data, 'base64') })
      if (update.content?.type !== 'text') return
      if (update.messageId !== part) {
        pause()
        void collect()
      }
      part = update.messageId
      if (turn.signal.aborted) return
      const added = text ? update.content.text : update.content.text.trimStart()
      if (!added) return
      text += added
      out.push(added)
    })
    signal.addEventListener('abort', cancel, { once: true })
    // Cleanup depends on the agent, not on the reader: after an abort nobody reads any more.
    run()
      .then(() => out.close(), out.close)
      .finally(() => {
        open = false
        signal.removeEventListener('abort', cancel)
        listeners.delete(session.id)
        turns.delete(session.id)
        if (!session.kept) close(link, session.id)
      })

    return {
      [Symbol.asyncIterator]: () => out[Symbol.asyncIterator](),
      steer(message) {
        if (!open) return
        waiting.push(message)
        if (!text) cancel()
      },
    }
  }

  return {
    id,
    label,
    via,
    login,
    install,
    note,
    keeps: true,
    fields: [{ name: 'model', label: 'Model', type: 'select' }, { name: 'effort', label: 'Effort', type: 'select', default: 'low', options: ['low', 'medium', 'high'] }],

    async describe() {
      const link = await connection.get()
      const session = await open(link)
      close(link, session.sessionId)
      const model = optionOf(session.configOptions, 'model')
      const options = (model?.options ?? []).map(({ value, name }) => ({ value, name }))
      return { plan: planOf?.(session), fields: { model: { value: model?.currentValue ?? '', options } } }
    },

    async reply({ chat, place, messages, opening = [], think, instructions, tools, guard, mark, onContext, onAction, onPicture, profile = 'meldbot', quiet }, { model, effort = 'low' }, signal) {
      const link = await connection.get()
      let session = sessions.get(chat)
      const busy = session && turns.has(session.id)
      const team = tools && serverAt(tools.url, named(TEAM, tools.url + JSON.stringify(tools.list)))
      const fresh = !session || busy || session.profile !== profile || session.instructions !== instructions || session.team !== team?.name || session.link !== link || session.seen !== trace(messages.slice(0, -1))
      if (fresh) {
        if (session?.link === link && !busy) close(link, session.id)
        // Each role has its own instructions, even when tabs are opened in parallel.
        const cwd = path.join(folder, 'profile-' + profile)
        mkdirSync(cwd, { recursive: true })
        const file = path.join(cwd, 'AGENTS.md')
        const servers = [quiet ? undefined : computerFor(place), team].filter(Boolean)
        const text = `${[instructions, servers.length > 0 && ON_DEMAND, RULES].filter(Boolean).join('\n')}\n`
        const meta = system?.(link.greeting, text)
        // All sessions share one process, and `agy` 1.6.3 shows each of them the files of every session before it,
        // so with a better way a file from an older Meldbot must go too.
        if (meta) rmSync(file, { force: true })
        else writeFileSync(file, text)
        const result = await open(link, cwd, servers, meta)
        session = { tools: servers.map(({ name }) => name), profile, instructions, team: team?.name, id: result.sessionId, link, options: result.configOptions, model: optionOf(result.configOptions, 'model')?.currentValue, seen: '', gallery: picturesOf && createGallery(picturesOf(result.sessionId)) }
        if (chat) {
          session.kept = true
          sessions.delete(chat)
          sessions.set(chat, session)
          for (const [oldChat, old] of sessions) {
            if (sessions.size <= maxSessions) break
            if (oldChat === chat || turns.has(old.id)) continue
            sessions.delete(oldChat)
            old.kept = false
            close(old.link, old.id)
          }
        }
      } else if (chat) {
        sessions.delete(chat)
        sessions.set(chat, session)
      }
      await configure(link, session, model, think ? 'high' : effort)
      const news = fresh ? opening : opening.filter((text) => !session.opening.includes(text))
      session.opening = opening
      return prompt(link, session, messages, news, fresh, signal, onContext, onAction, onPicture, quiet, guard, mark)
    },

    stop: () => connection.stop(),
  }
}

const named = (name, url) => `${name}_${createHash('sha256').update(url).digest('hex').slice(0, 8)}`
const isOnDemand = (toolCall) => toolCall?.name === 'call_mcp_tool'
const isChoice = (toolCall) => String(toolCall?.rawInput?.ToolName ?? toolCall?.name).endsWith(SHOW_CHOICE.name)
const isDirect = (toolCall, server) => String(toolCall?.name).startsWith(server ? `mcp_${server}_` : 'mcp_')
const serverAt = (url, name) => ({ type: 'http', name, url, headers: [] })

const KINDS = { execute: 'command', search: 'search', fetch: 'search', edit: 'files', delete: 'files', move: 'files', read: 'files' }
/** A tool call as an action. An update may leave out what has not changed, and then only the state counts. */
function describeCall({ sessionUpdate, name, title, kind, rawInput }) {
  if (rawInput?.ServerName) return describeTool(`${rawInput.ServerName}__${rawInput.ToolName ?? name ?? ''}`, rawInput.Arguments)
  if (!title && !kind) return {}
  // `agy` keeps the tools' descriptions in files and reads them first. That is not work on the user's task.
  if (title?.includes(TEAM) || title?.includes(COMPUTER)) return null
  const input = rawInput?.command ?? rawInput?.CommandLine ?? rawInput?.query
  // A new title alone, e.g. "Listed 3 files", does not change what the action is.
  if (!kind && sessionUpdate === 'tool_call_update') return input ? { detail: action('tool', input).detail } : {}
  return action(KINDS[kind] ?? 'tool', input ?? title)
}

/** Who said what; the split into messages and the whitespace do not matter. */
const trace = (messages) => {
  const turns = []
  for (const { role, text, files } of messages) {
    if (role === 'assistant' && files?.length > 0) continue
    // The chat is saved without the hidden ending.
    const words = withoutEnding(text).replace(/\s+/g, '')
    if (turns.at(-1)?.[0] === role) turns.at(-1)[1] += words
    else if (words) turns.push([role, words])
  }
  return JSON.stringify(turns)
}

const toBlock = ({ text, image }) =>
  image ? { type: 'image', mimeType: image.type, data: image.data } : { type: 'text', text }
