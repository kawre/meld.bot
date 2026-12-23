// Dostawca oparty na Agent Client Protocol: uruchamia agenta zalogowanego na konto użytkownika
// i rozmawia z nim przez stdin/stdout. Kolejna subskrypcja z agentem ACP to tylko nowa konfiguracja.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createChannel } from '../core/channel.js'
import { ChatError } from '../core/ports.js'
import { createConsent } from './consent.js'
import { COMPUTER, createConnection, signedOut } from './process.js'
import { toParts } from './transcript.js'

const RULES = 'To okno czatu, nie edytor: na zwykłe pytania odpowiadaj od razu, bez planów i bez tworzenia plików.'
const AUTH_REQUIRED = -32000

/**
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.label
 * @param {string} [options.note]
 * @param {string} options.via nazwa programu agenta
 * @param {string} options.login polecenie logowania
 * @param {string} options.install strona z instalacją
 * @param {() => string | null} options.command ścieżka do agenta, null gdy go nie ma
 * @param {string[]} options.args
 * @param {string} options.folder osobny folder roboczy agenta
 * @param {import('./consent.js').Ask} options.ask pytanie o zgodę
 * @param {string} [options.computer] adres narzędzi osobnego komputera agentów
 * @param {(session: object) => string | undefined} [options.planOf] nazwa planu konta
 * @returns {import('../core/ports.js').Provider & {stop(): void}}
 */
export function createAcpProvider({ id, label, via, login, install, note, command, args, folder, ask, computer, planOf }) {
  // Agent sam pamięta rozmowę; `seen` mówi, czy zgadza się z tym, co widać w oknie.
  const sessions = new Map()
  const turns = new Map()
  const listeners = new Map()

  const mcpServers = computer ? [{ type: 'http', name: COMPUTER, url: computer, headers: [] }] : []
  /** Na osobnym komputerze agent robi, co chce, a na tym, na którym działa Meldbot, nic. */
  const isComputer = (toolCall) =>
    toolCall?.name === 'call_mcp_tool' && toolCall.rawInput?.ServerName === COMPUTER

  async function askUser({ sessionId, toolCall, options }) {
    const turn = turns.get(sessionId)
    const cancelled = { outcome: { outcome: 'cancelled' } }
    if (!turn || turn.signal.aborted) return cancelled
    const { signal } = turn
    const detail = toolCall?.rawInput ? JSON.stringify(toolCall.rawInput, null, 2) : ''
    const allowed = computer
      ? isComputer(toolCall)
      : await turn.consent({ title: `${label}: ${toolCall?.title ?? 'nieznane działanie'}`, detail }, signal)
    if (signal.aborted) return cancelled
    turn.denied ||= !allowed
    const option = options.find(({ kind }) => kind === (allowed ? 'allow_once' : 'reject_once'))
    return option ? { outcome: { outcome: 'selected', optionId: option.optionId } } : cancelled
  }

  const connection = createConnection({
    label,
    command,
    args,
    folder,
    greet: (link) =>
      link.call('initialize', {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: 'meldbot', title: 'Meldbot', version: '1.0.0' },
      }),
    onNotify: (method, params) => method === 'session/update' && listeners.get(params.sessionId)?.(params.update),
    // Nie udostępniamy agentowi plików ani terminala przez Meldbota.
    onRequest: async (method, params) => (method === 'session/request_permission' ? askUser(params) : undefined),
  })

  const open = (link, cwd = folder) =>
    link.call('session/new', { cwd, mcpServers }).catch((error) => {
      if (error.rpc !== AUTH_REQUIRED) throw error
      // Następna próba uruchomi agenta od nowa, już z nowym logowaniem.
      connection.stop()
      throw signedOut(label, login)
    })
  const close = (link, sessionId) => void link.call('session/close', { sessionId }).catch(() => {})
  const optionOf = (options, category) => options?.find((option) => option.category === category)

  /** Ustawia model i głębokość myślenia, o ile agent je udostępnia. */
  async function configure(link, session, model, think) {
    const set = async (category, value) => {
      const option = optionOf(session.options, category)
      if (!value || !option || option.currentValue === value) return
      if (!option.options.some((item) => item.value === value)) return
      const result = await link.call('session/set_config_option', { sessionId: session.id, configId: option.id, value })
      session.options = result?.configOptions ?? session.options
    }
    // Tryb z pytaniem o zgodę, niezależnie od tego, co ustawiono w samym agencie.
    await set('mode', 'default')
    await set('model', model)
    await set('thought_level', think ? 'high' : 'low')
  }

  /**
   * ACP nie ma dopisywania w trakcie, a drugi prompt obok pierwszego potrafi zawiesić agenta.
   * Przerywamy więc pracę i w tej samej sesji, z całym kontekstem, wysyłamy dopisek.
   */
  function prompt(link, session, messages, fresh, signal, onContext) {
    const out = createChannel()
    const waiting = []
    const log = [...messages]
    let text = ''
    let part
    let open = true
    const turn = { signal, denied: false, consent: createConsent(ask) }

    const settle = (step) => {
      if (!text) return
      log.push({ role: 'assistant', text })
      if (step) out.push({ step: true })
      text = ''
    }
    const cancel = () => {
      turn.cut.abort()
      link.notify('session/cancel', { sessionId: session.id })
    }

    async function run() {
      let next = toParts(messages, fresh)
      for (;;) {
        const cut = new AbortController()
        Object.assign(turn, { cut, signal: AbortSignal.any([signal, cut.signal]) })
        const { stopReason } = await link.call('session/prompt', { sessionId: session.id, prompt: next.map(toBlock) })
        const answered = text !== ''
        settle(false)
        if (waiting.length > 0 && !signal.aborted) {
          const added = waiting.splice(0)
          log.push(...added)
          for (const { id } of added) out.push({ steered: id })
          next = added.flatMap((message) => toParts([message]))
          continue
        }
        open = false
        session.seen = trace(log)
        if (stopReason === 'refusal') throw new ChatError('model', 'Model odmówił odpowiedzi.')
        if (stopReason !== 'end_turn') throw new ChatError('model', 'Odpowiedź została ucięta, bo osiągnęła limit.')
        // Po odmowie agent potrafi skończyć bez słowa.
        if (!answered && turn.denied) out.push('Nie zrobiłem tego, bo nie dostałem zgody.')
        return
      }
    }

    if (signal.aborted) {
      out.close()
      return out
    }
    turns.set(session.id, turn)
    listeners.set(session.id, (update) => {
      // Tekst sprzed użycia narzędzia i każda wcześniejsza wiadomość to komunikaty z pracy.
      if (update.sessionUpdate === 'usage_update') onContext?.(update.used, update.size)
      if (update.sessionUpdate === 'tool_call') settle(true)
      if (update.sessionUpdate !== 'agent_message_chunk' || update.content?.type !== 'text') return
      if (update.messageId !== part) settle(true)
      part = update.messageId
      const added = text ? update.content.text : update.content.text.trimStart()
      if (!added) return
      text += added
      out.push(added)
    })
    signal.addEventListener('abort', cancel, { once: true })
    // Sprzątanie zależy od agenta, nie od czytającego: po przerwaniu nikt już nie czyta.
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
        cancel()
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
    fields: [{ name: 'model', label: 'Model', type: 'select' }],

    async describe() {
      const link = await connection.get()
      const session = await open(link)
      close(link, session.sessionId)
      const model = optionOf(session.configOptions, 'model')
      const options = (model?.options ?? []).map(({ value, name }) => ({ value, name }))
      return { plan: planOf?.(session), fields: { model: { value: model?.currentValue ?? '', options } } }
    },

    async reply({ chat, messages, think, instructions, onContext, profile = 'meldbot' }, { model }, signal) {
      const link = await connection.get()
      let session = sessions.get(chat)
      const busy = session && turns.has(session.id)
      const fresh = !session || busy || session.profile !== profile || session.instructions !== instructions || session.link !== link || session.seen !== trace(messages.slice(0, -1))
      if (fresh) {
        if (session?.link === link && !busy) close(link, session.id)
        // Każda rola ma własne instrukcje, także przy równoległym otwieraniu kart.
        const cwd = path.join(folder, 'profile-' + profile)
        mkdirSync(cwd, { recursive: true })
        writeFileSync(path.join(cwd, 'AGENTS.md'), `${instructions}\n${RULES}\n`)
        const result = await open(link, cwd)
        session = { profile, instructions, id: result.sessionId, link, options: result.configOptions, seen: '' }
        if (chat) {
          session.kept = true
          sessions.set(chat, session)
        }
      }
      await configure(link, session, model, think)
      return prompt(link, session, messages, fresh, signal, onContext)
    },

    stop: () => connection.stop(),
  }
}

/** Kto co powiedział; podział na wiadomości i odstępy nie mają znaczenia. */
const trace = (messages) => {
  const turns = []
  for (const { role, text } of messages) {
    const words = text.replace(/\s+/g, '')
    if (turns.at(-1)?.[0] === role) turns.at(-1)[1] += words
    else if (words) turns.push([role, words])
  }
  return JSON.stringify(turns)
}

const toBlock = ({ text, image }) =>
  image ? { type: 'image', mimeType: image.type, data: image.data } : { type: 'text', text }
