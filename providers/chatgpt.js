// Subskrypcja ChatGPT przez oficjalne `codex app-server`, przeznaczone do wbudowywania w inne aplikacje.
// Loguje się samo `codex`; Meldbot nie czyta jego tokenów.
import { createChannel } from '../core/channel.js'
import { ChatError } from '../core/ports.js'
import { createConsent } from './consent.js'
import { COMPUTER, createConnection, findCommand, localApps, signedOut } from './process.js'
import { toParts } from './transcript.js'

const LOGIN = 'codex login'
// Wyszukiwarka i polecenia, każde za zgodą. Bez wtyczek, przeglądarki i sterowania komputerem.
// Bez `unified_exec_tty`, bo do raz uruchomionego programu Codex wpisywałby kolejne polecenia już bez pytania.
// `code_mode_host` musi zostać włączony: przez niego działa wyszukiwarka. Sam nie ma dostępu do plików ani sieci.
const DISABLED = [
  'unified_exec_tty', 'view_image', 'apps', 'plugins', 'hooks', 'multi_agent',
  'browser_use', 'browser_use_external', 'computer_use',
]
/** Z osobnym komputerem agentów nie ma poleceń na tym, na którym działa Meldbot. */
const argsFor = (computer) =>
  ['app-server', ...[...DISABLED, ...(computer ? ['shell_tool', 'unified_exec'] : [])].flatMap((feature) => ['--disable', feature])]
const toInput = (messages) =>
  toParts(messages).map(({ text, image }) => (image ? { type: 'image', url: image.url } : { type: 'text', text, text_elements: [] }))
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

  /** Pyta o polecenie albo zmianę pliku. Innych próśb nie obsługujemy, więc Codex dostaje odmowę. */
  async function askUser(method, { threadId, itemId, command, cwd, reason }) {
    const kind = { 'item/commandExecution/requestApproval': 'polecenie', 'item/fileChange/requestApproval': 'zmiana plików' }[method]
    if (!kind) return undefined
    const turn = turns.get(threadId)
    if (!turn || turn.signal.aborted) return { decision: 'cancel' }
    if (computer) return { decision: 'decline' }
    const changes = turn.changes.get(itemId)?.map(({ path, diff }) => `${path}\n${diff}`)
    const detail = [reason, command, ...(changes ?? []), cwd && `Folder: ${cwd}`].filter(Boolean).join('\n\n')
    const allowed = await turn.consent({ title: `ChatGPT: ${kind}`, detail }, turn.signal)
    return { decision: turn.signal.aborted ? 'cancel' : allowed ? 'accept' : 'decline' }
  }

  const connection = createConnection({
    label: 'ChatGPT',
    command,
    args: [...before, ...argsFor(computer)],
    folder,
    async greet(link) {
      await link.call('initialize', {
        clientInfo: { name: 'meldbot', title: 'Meldbot', version: '1.0.0' },
        // Potrzebne do zamykania poleceń, które przetrwały odpowiedź.
        capabilities: { experimentalApi: true },
      })
      link.notify('initialized', {})
    },
    onNotify(method, params) {
      const turn = turns.get(params?.threadId)
      if (method === 'item/started' && params.item.type === 'fileChange') turn?.changes.set(params.item.id, params.item.changes)
      if (method === 'item/completed') turn?.onItem(params.item)
      if (method === 'thread/tokenUsage/updated') {
        const usage = params.tokenUsage
        turn?.onContext?.(usage?.last?.totalTokens, usage?.modelContextWindow)
      }
      if (method === 'turn/completed') turn?.done(params.turn)
    },
    onRequest: askUser,
  })

  async function connect() {
    const link = await connection.get()
    const { account } = await link.call('account/read', { refreshToken: false })
    if (!account) {
      // Działający Codex nie zauważa nowego logowania, więc następna próba uruchomi go od nowa.
      connection.stop()
      throw signedOut('ChatGPT', login)
    }
    return { link, account }
  }

  /** Odpowiedź rusza od razu, a zdarzenia zbiera kolejka, bo dopisek może przyjść w każdej chwili. */
  function answer(link, threadId, messages, effort, signal, onContext) {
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
      consent: createConsent(ask),
      changes: new Map(),
      done: resolve,
      onContext,
      onItem({ type, text, phase, clientId }) {
        // Nie każdy model oznacza komentarze; wtedy poznajemy je po tym, że praca trwa dalej.
        if (type !== 'userMessage' && type !== 'reasoning') release(true)
        if (type === 'agentMessage') held = text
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
        throw new ChatError(code, `ChatGPT: ${error?.message ?? 'odpowiedź została przerwana'}`)
      }
      release(false)
    }
    finish()
      .then(() => out.close(), out.close)
      .finally(() => {
        signal.removeEventListener('abort', interrupt)
        turns.delete(threadId)
        // Długie polecenie działałoby dalej po odpowiedzi albo zatrzymaniu, a nikt by go już nie widział.
        link.call('thread/backgroundTerminals/clean', { threadId }).catch(() => {})
          .then(() => link.call('thread/unsubscribe', { threadId })).catch(() => {})
      })

    return {
      [Symbol.asyncIterator]: () => out[Symbol.asyncIterator](),
      steer(message) {
        // Odmowa znaczy, że odpowiedź właśnie się skończyła.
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
      ? 'Odpowiedzi zużywają limity Twojego konta. Agent pracuje na własnym komputerze i nie pyta tam o zgodę.'
      : 'Odpowiedzi zużywają limity Twojego konta. Przed poleceniem lub zmianą pliku agent pyta o zgodę.',
    fields: [{ name: 'model', label: 'Model', type: 'select' }],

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
      const plan = account.type === 'chatgpt' ? account.planType : 'klucz API'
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

    async reply({ messages, think, instructions, onContext }, { model }, signal) {
      const { link } = await connect()
      // Serwery MCP z ustawień użytkownika mogłyby działać na jego komputerze, więc je wyłączamy.
      const { config } = await link.call('config/read', {})
      const servers = Object.keys(config.mcp_servers ?? {}).map((name) => [name, { enabled: false }])
      if (computer) servers.push([COMPUTER, { url: computer, default_tools_approval_mode: 'approve', tool_timeout_sec: 620 }])
      const { thread } = await link.call('thread/start', {
        cwd: folder,
        model: model || null,
        approvalPolicy: 'untrusted',
        approvalsReviewer: 'user',
        sandbox: 'read-only',
        ephemeral: true,
        baseInstructions: instructions,
        config: { project_doc_max_bytes: 0, web_search: 'live', mcp_servers: Object.fromEntries(servers) },
      })
      return answer(link, thread.id, messages, think ? 'high' : 'low', signal, onContext)
    },

    stop: () => connection.stop(),
  }
}
