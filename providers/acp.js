// Dostawca oparty na Agent Client Protocol: uruchamia agenta zalogowanego na konto użytkownika
// i rozmawia z nim przez stdin/stdout. Kolejna subskrypcja z agentem ACP to tylko nowa konfiguracja.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ChatError } from '../core/ports.js'
import { createConnection, signedOut } from './process.js'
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
 * @param {(tool: {title: string, detail: string}, signal: AbortSignal) => Promise<boolean>} options.ask pytanie o zgodę
 * @param {(session: object) => string | undefined} [options.planOf] nazwa planu konta
 * @returns {import('../core/ports.js').Provider & {stop(): void}}
 */
export function createAcpProvider({ id, label, via, login, install, note, command, args, folder, ask, planOf }) {
  // Agent sam pamięta rozmowę; `seen` mówi, czy zgadza się z tym, co widać w oknie.
  const sessions = new Map()
  const turns = new Map()
  const listeners = new Map()

  async function askUser({ sessionId, toolCall, options }) {
    const turn = turns.get(sessionId)
    const cancelled = { outcome: { outcome: 'cancelled' } }
    if (!turn || turn.signal.aborted) return cancelled
    const detail = toolCall?.rawInput ? JSON.stringify(toolCall.rawInput, null, 2).slice(0, 1500) : ''
    const allowed = await ask({ title: `${label}: ${toolCall?.title ?? 'nieznane działanie'}`, detail }, turn.signal)
    if (turn.signal.aborted) return cancelled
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
    link.call('session/new', { cwd, mcpServers: [] }).catch((error) => {
      throw error.rpc === AUTH_REQUIRED ? signedOut(label, login) : error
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

  async function* prompt(link, session, messages, fresh, signal) {
    if (signal.aborted) return
    const queue = []
    let wake = () => {}
    let result = null
    let answer = ''
    let part

    const turn = { signal, denied: false }
    turns.set(session.id, turn)
    listeners.set(session.id, (update) => {
      if (update.sessionUpdate !== 'agent_message_chunk' || update.content?.type !== 'text') return
      // Między krokami agent zaczyna nową wiadomość; bez odstępu zlałaby się z poprzednią.
      const text = (answer && update.messageId !== part ? '\n\n' : '') + update.content.text
      part = update.messageId
      answer += text
      queue.push(text)
      wake()
    })
    const cancel = () => link.notify('session/cancel', { sessionId: session.id })
    signal.addEventListener('abort', cancel, { once: true })
    // Sprzątanie zależy od agenta, nie od czytającego: po przerwaniu nikt już nie czyta.
    link
      .call('session/prompt', { sessionId: session.id, prompt: toParts(messages, fresh).map(toBlock) })
      .then(
        ({ stopReason }) => {
          session.seen = trace([...messages, { role: 'assistant', text: answer }])
          result = { stopReason }
        },
        (error) => (result = { error }),
      )
      .finally(() => {
        signal.removeEventListener('abort', cancel)
        listeners.delete(session.id)
        turns.delete(session.id)
        if (!session.kept) close(link, session.id)
        wake()
      })

    for (;;) {
      while (queue.length > 0) yield queue.shift()
      if (result) break
      await new Promise((resolve) => (wake = resolve))
    }
    if (result.error) throw result.error
    if (result.stopReason === 'refusal') throw new ChatError('model', 'Model odmówił odpowiedzi.')
    if (result.stopReason !== 'end_turn') throw new ChatError('model', 'Odpowiedź została ucięta, bo osiągnęła limit.')
    // Po odmowie agent potrafi skończyć bez słowa.
    if (!answer && turn.denied) yield 'Nie zrobiłem tego, bo nie dostałem zgody.'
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

    async reply({ chat, messages, think, instructions, profile = 'meldbot' }, { model }, signal) {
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
      return prompt(link, session, messages, fresh, signal)
    },

    stop: () => connection.stop(),
  }
}

const trace = (messages) => JSON.stringify(messages.map(({ role, text }) => [role, text]))

const toBlock = ({ text, image }) =>
  image ? { type: 'image', mimeType: image.type, data: image.data } : { type: 'text', text }
