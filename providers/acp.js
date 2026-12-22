// Dostawca oparty na Agent Client Protocol: uruchamia agenta zalogowanego na konto użytkownika
// i rozmawia z nim przez stdin/stdout. Kolejna subskrypcja z agentem ACP to tylko nowa konfiguracja.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { ChatError } from '../core/ports.js'

const RULES = 'To okno czatu, nie edytor: na zwykłe pytania odpowiadaj od razu, bez planów i bez tworzenia plików.'
const AUTH_REQUIRED = -32000

export function findCommand(name, extra = []) {
  const file = process.platform === 'win32' ? `${name}.exe` : name
  const folders = [...(process.env.PATH ?? '').split(path.delimiter), ...extra, path.join(os.homedir(), '.local', 'bin')]
  return folders.filter(Boolean).map((folder) => path.join(folder, file)).find((full) => existsSync(full)) ?? null
}

/** Jeden proces agenta, uruchamiany przy pierwszym użyciu i ponownie po awarii. */
function createConnection({ label, command, args, cwd, onRequest }) {
  let current = null

  function start() {
    const child = spawn(command, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    const pending = new Map()
    const listeners = new Map()
    const stopped = () => new ChatError('model', `${label} przestało działać. Ponów.`)
    let closed = false
    let nextId = 0

    const send = (message) => closed || child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
    const call = (method, params) =>
      new Promise((resolve, reject) => {
        if (closed) return reject(stopped())
        const id = ++nextId
        pending.set(id, { resolve, reject })
        send({ id, method, params })
      })
    const link = { call, listeners, notify: (method, params) => send({ method, params }), kill: () => child.kill() }

    const fail = () => {
      closed = true
      if (current === ready) current = null
      for (const { reject } of pending.values()) reject(stopped())
      pending.clear()
    }
    child.on('error', fail)
    child.on('close', fail)
    child.stdin.on('error', () => {})

    createInterface({ input: child.stdout }).on('line', async (line) => {
      let message
      try {
        message = JSON.parse(line)
      } catch {
        return
      }
      if (message.method === undefined) {
        const waiting = pending.get(message.id)
        pending.delete(message.id)
        const { error } = message
        if (error) waiting?.reject(Object.assign(new ChatError('model', `${label}: ${error.message}`), { rpc: error.code }))
        else waiting?.resolve(message.result)
      } else if (message.id === undefined) {
        if (message.method === 'session/update') listeners.get(message.params.sessionId)?.(message.params.update)
      } else if (message.method === 'session/request_permission') {
        const result = await onRequest(message.params).catch(() => ({ outcome: { outcome: 'cancelled' } }))
        send({ id: message.id, result })
      } else {
        // Nie udostępniamy agentowi plików ani terminala przez Meldbota.
        send({ id: message.id, error: { code: -32601, message: 'Method not found' } })
      }
    })

    const ready = call('initialize', {
      protocolVersion: 1,
      clientCapabilities: {},
      clientInfo: { name: 'meldbot', title: 'Meldbot', version: '1.0.0' },
    }).then(() => link)
    return ready
  }

  return {
    get: () => (current ??= start()),
    stop: () => void current?.then((link) => link.kill(), () => {}),
  }
}

/**
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.label
 * @param {string} [options.note]
 * @param {string | null} options.command ścieżka do agenta, null gdy go nie ma
 * @param {string[]} options.args
 * @param {string} options.folder osobny folder roboczy agenta
 * @param {(tool: {title: string, detail: string}, signal: AbortSignal) => Promise<boolean>} options.ask pytanie o zgodę
 * @param {string} options.missing komunikat, gdy agenta nie ma
 * @param {string} options.signedOut komunikat, gdy agent nie jest zalogowany
 * @param {(session: object) => string | undefined} [options.planOf] nazwa planu konta
 * @returns {import('../core/ports.js').Provider & {stop(): void}}
 */
export function createAcpProvider({ id, label, note, command, args, folder, ask, missing, signedOut, planOf }) {
  // Agent sam pamięta rozmowę; `seen` mówi, czy zgadza się z tym, co widać w oknie.
  const sessions = new Map()
  const turns = new Map()

  async function onRequest({ sessionId, toolCall, options }) {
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

  const connection = command && createConnection({ label, command, args, cwd: folder, onRequest })
  const connect = async () => {
    if (!connection) throw new ChatError('setup', missing)
    mkdirSync(folder, { recursive: true })
    return connection.get()
  }

  const open = (link, cwd = folder) =>
    link.call('session/new', { cwd, mcpServers: [] }).catch((error) => {
      throw error.rpc === AUTH_REQUIRED ? new ChatError('setup', signedOut) : error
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
    link.listeners.set(session.id, (update) => {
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
      .call('session/prompt', { sessionId: session.id, prompt: toPrompt(messages, fresh) })
      .then(
        ({ stopReason }) => {
          session.seen = trace([...messages, { role: 'assistant', text: answer }])
          result = { stopReason }
        },
        (error) => (result = { error }),
      )
      .finally(() => {
        signal.removeEventListener('abort', cancel)
        link.listeners.delete(session.id)
        turns.delete(session.id)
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
    note,
    fields: [{ name: 'model', label: 'Model', type: 'select' }],

    async describe() {
      const link = await connect()
      const session = await open(link)
      close(link, session.sessionId)
      const model = optionOf(session.configOptions, 'model')
      const plan = planOf?.(session)
      const options = (model?.options ?? []).map(({ value, name }) => ({ value, name }))
      return { note: plan && `Połączono: ${plan}.`, fields: { model: { value: model?.currentValue ?? '', options } } }
    },

    async reply({ chat, messages, think, instructions, profile = 'meldbot' }, { model }, signal) {
      const link = await connect()
      let session = sessions.get(chat)
      const busy = session && turns.has(session.id)
      const fresh = !session || busy || session.profile !== profile || session.link !== link || session.seen !== trace(messages.slice(0, -1))
      if (fresh) {
        if (session?.link === link && !busy) close(link, session.id)
        // Każda rola ma własne instrukcje, także przy równoległym otwieraniu kart.
        const cwd = path.join(folder, 'profile-' + profile)
        mkdirSync(cwd, { recursive: true })
        writeFileSync(path.join(cwd, 'AGENTS.md'), `${instructions}\n${RULES}\n`)
        const result = await open(link, cwd)
        session = { profile, id: result.sessionId, link, options: result.configOptions, seen: '' }
        if (chat) sessions.set(chat, session)
      }
      await configure(link, session, model, think)
      return prompt(link, session, messages, fresh, signal)
    },

    stop: () => connection?.stop(),
  }
}

const trace = (messages) => JSON.stringify(messages.map(({ role, text }) => [role, text]))

function toPrompt(messages, fresh) {
  const last = messages.at(-1)
  const earlier = fresh ? messages.slice(0, -1) : []
  const blocks = []
  if (earlier.length > 0) {
    const lines = earlier.map(({ role, text, files }) =>
      [role === 'user' ? 'Użytkownik:' : 'Ty:', ...files.map(({ name }) => `[plik: ${name}]`), text].join(' '),
    )
    const history = lines.join('\n\n')
    blocks.push({ type: 'text', text: `Dotychczasowa rozmowa:\n\n${history}\n\nNowa wiadomość użytkownika jest na końcu.` })
  }
  // Nowa sesja nie zna wcześniejszych załączników, więc dołączamy je jeszcze raz.
  for (const { name, kind, data } of [...earlier, last].flatMap(({ files }) => files)) {
    const image = kind === 'image' && /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(data)
    if (image) blocks.push({ type: 'image', mimeType: image[1], data: image[2] })
    else if (kind !== 'image') blocks.push({ type: 'text', text: `Plik „${name}”:\n\n${data}` })
  }
  if (last.text) blocks.push({ type: 'text', text: last.text })
  return blocks
}
