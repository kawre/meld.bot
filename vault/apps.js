// The user's apps connected through Composio: the key, which agent may use which app, and a log of every use.
// Like with tokens, who is asking comes from the Meldbot server and everything else is decided here. An action runs in two steps:
// `prepare` says exactly what would be sent and whether it needs the user's yes, and `run` sends that and nothing else, once.
import { LIMITS, MAX_ANSWER } from '../core/apps.js'
import { ChatError } from '../core/ports.js'
import { createMask } from '../core/secrets.js'
import { REGIONS, wrongKey } from './composio.js'

const MAX_LOG = 500
const SHOWN = 100
const MAX_FOUND = 14_000
/** The user can take a while to answer, but not for ever. */
const KEEP = 24 * 60 * 60 * 1000
const MAX_WAITING = 100
const AGENT = /^[a-z][a-z0-9-]{0,40}$/
const APP = /^[a-z0-9][a-z0-9_-]{0,60}$/
const ACTION = /^[A-Z0-9][A-Z0-9_-]{0,120}$/i

const invalid = (message) => new ChatError('invalid', message)
/** Tells the agent why it got nothing. The user does not see it, so it is not translated. */
const refuse = (text) => new ChatError('forbidden', text)
const line = (text, max) => (typeof text === 'string' ? text.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max) : '')

/** Composio marks what each action does, "on a best-effort basis", so its name must say the same. Whatever is unclear needs the user's yes. */
const OTHER_MARKS = ['createHint', 'updateHint', 'destructiveHint']
const CHANGING = /(^|_)(ADD|APPEND|APPLY|APPROVE|ARCHIVE|BATCH|BUY|CANCEL|CLEAR|COPY|CREATE|DELETE|DISABLE|DUPLICATE|EDIT|EMPTY|ENABLE|EXECUTE|FORWARD|IMPORT|INSERT|INVITE|JOIN|LEAVE|MODIFY|MOVE|ORDER|PATCH|PAY|POST|PUBLISH|PURCHASE|PUT|REMOVE|RENAME|REPLACE|REPLY|RUN|SAVE|SCHEDULE|SEND|SET|SHARE|START|STOP|SUBSCRIBE|TRASH|UNSUBSCRIBE|UNTRASH|UPDATE|UPLOAD|UPSERT|WATCH|WRITE)(_|$)/
const READING = /_(CHECK|COUNT|DESCRIBE|DOWNLOAD|EXPORT|FETCH|FIND|GET|LIST|LOOKUP|QUERY|READ|RETRIEVE|SEARCH|SHOW|VIEW)(_|$)/
export function onlyReads({ slug, tags }) {
  const name = String(slug).toUpperCase()
  return Array.isArray(tags) && tags.includes('readOnlyHint') && !tags.some((tag) => OTHER_MARKS.includes(tag)) && READING.test(name) && !CHANGING.test(name)
}

/** The description of an input without what only takes up room. */
function brief(schema, depth = 0) {
  if (typeof schema !== 'object' || !schema) return {}
  const { type, description, enum: choices, default: usual, items, properties, required } = schema
  return {
    ...(type && { type }),
    ...(description && depth > 0 && { about: line(description, 200) }),
    ...(Array.isArray(choices) && { enum: choices.slice(0, 30) }),
    ...(usual !== undefined && usual !== null && usual !== '' && { default: usual }),
    ...(items && depth < 4 && { items: brief(items, depth + 1) }),
    ...(properties && depth < 4 && { properties: Object.fromEntries(Object.entries(properties).map(([name, one]) => [name, brief(one, depth + 1)])) }),
    ...(Array.isArray(required) && required.length > 0 && { required }),
  }
}

/**
 * @typedef {{name: string, label: string, agents: string[], account?: string, pending?: {account: string, until: number}}} Saved
 * @param {object} options
 * @param {{read(name: string): string | undefined, write(name: string, text: string): void}} options.storage encrypts what it keeps
 * @param {ReturnType<import('./composio.js').createComposio>} options.composio
 * @param {string[]} [options.regions]
 * @returns {import('../core/ports.js').AppStore}
 */
export function createAppStore({ storage, composio, regions = REGIONS, newId = () => crypto.randomUUID(), now = Date.now }) {
  /** @type {{user: string, key?: string, base?: string, apps: Record<string, Saved>} | undefined} */
  let data
  /** @type {import('../src/types.ts').AppUse[]} */
  let log
  /** What agents are about to do. */
  const waiting = new Map()

  function open() {
    if (data) return true
    try {
      // A random name for the user is all Composio is told about who it is.
      const saved = JSON.parse(storage.read('apps') ?? 'null') ?? { user: `meldbot-${newId()}`, apps: {} }
      log = JSON.parse(storage.read('apps-log') ?? '[]')
      data = saved
      return true
    } catch {
      return false
    }
  }
  /** Saving comes first, so that what works is always what is saved. */
  function keep(change) {
    const next = { ...data, ...change }
    storage.write('apps', JSON.stringify(next))
    data = next
  }
  const keepApp = (id, change) => keep({ apps: { ...data.apps, [id]: { ...data.apps[id], ...change } } })
  function check() {
    if (!open()) throw new ChatError('missing', 'The saved key to Composio cannot be opened. Enter it again.')
    if (!data.key) throw new ChatError('setup', 'Enter the key to Composio first.')
    return { base: data.base, key: data.key }
  }
  function saveLog(next) {
    storage.write('apps-log', JSON.stringify(next))
    log = next
  }
  function note(entry) {
    const id = newId()
    saveLog([...log, { id, at: now(), ...entry }].slice(-MAX_LOG))
    return (outcome) => saveLog(log.map((one) => (one.id === id ? { ...one, outcome } : one)))
  }
  const find = (id) => (typeof id === 'string' && Object.hasOwn(data.apps, id) ? data.apps[id] : undefined)

  /** Takes over a sign-in the user has finished. The one it replaces is removed. */
  function settle(id, status, pending) {
    const app = find(id)
    // Someone else may have been faster while we asked.
    if (!app?.pending || app.pending.account !== pending) return
    if (status === 'ACTIVE') {
      keepApp(id, { account: pending, pending: undefined, label: '' })
      if (app.account) void composio.removeAccount(check(), app.account).catch(() => {})
    } else if (['FAILED', 'EXPIRED', 'REVOKED', 'INACTIVE'].includes(status) || app.pending.until < now()) keepApp(id, { pending: undefined })
  }

  async function show() {
    if (!open()) return { state: 'sealed', key: false, apps: [], log: [] }
    let found
    let problem
    if (data.key && Object.keys(data.apps).length > 0) {
      try {
        found = new Map((await composio.accounts(check(), data.user)).map((one) => [one.id, one.is_disabled ? 'INACTIVE' : one.status]))
        for (const [id, { pending }] of Object.entries(data.apps)) if (pending) settle(id, found.get(pending.account), pending.account)
      } catch (error) {
        if (!(error instanceof ChatError)) throw error
        problem = error.message
      }
    }
    const stateOf = ({ account, pending }) => {
      if (pending) return 'waiting'
      if (!account) return 'failed'
      if (!found) return 'unknown'
      return found.get(account) === 'ACTIVE' ? 'on' : 'expired'
    }
    return {
      state: 'on', key: Boolean(data.key), ...(problem && { problem }),
      apps: data.key ? Object.entries(data.apps).map(([id, app]) => ({ id, name: app.name, label: app.label, agents: app.agents, state: stateOf(app) })) : [],
      log: log.slice(-SHOWN).reverse().map(({ id: _, ...entry }) => entry),
    }
  }

  function allowed(agent, id) {
    const app = find(id)
    return app?.account && app.agents.includes(agent) ? app : undefined
  }
  const expired = (name) => new ChatError('setup', `The sign-in to ${name} has expired. Connect it again in the server settings, on the page "Connected apps".`)

  /** The account as Composio sees it now, before anybody is asked for anything. */
  async function accountOf(to, id, name, signal) {
    const app = find(id)
    const read = (account) => composio.account(to, account, signal).catch((error) => {
      if (error.status === 404) return {}
      throw error
    })
    if (app.pending) settle(id, (await read(app.pending.account)).status, app.pending.account)
    const found = await read(find(id)?.account ?? '')
    if (found.status !== 'ACTIVE' || found.is_disabled) throw expired(name)
    return found
  }

  /** After a failure: whether the sign-in is the reason. */
  const stillIn = (...what) => accountOf(...what).catch((error) => {
    if (error.code === 'setup') throw error
  })

  return {
    show,
    /** Which apps there are, for agents describing the settings. */
    names: () => (open() && data.key ? Object.values(data.apps).filter(({ account }) => account).map(({ name }) => name) : []),
    /** An empty key forgets the old one. The sign-ins at Composio stay there. */
    async key({ key }) {
      const next = typeof key === 'string' ? key.trim() : ''
      if (!open()) {
        if (!next) throw invalid('Paste the key.')
        // The old key is lost, so there is nothing left to protect.
        data = { user: `meldbot-${newId()}`, apps: {} }
        log = []
      }
      if (!next) {
        keep({ key: undefined, base: undefined, apps: Object.fromEntries(Object.entries(data.apps).map(([id, app]) => [id, { ...app, agents: [] }])) })
        waiting.clear()
        return show()
      }
      if (next.length < 8 || next.length > LIMITS.key || !/^[\x21-\x7e]+$/.test(next)) throw invalid('This does not look like a key. Copy it again from Composio.')
      for (const base of regions) {
        try {
          await composio.accounts({ base, key: next }, data.user)
        } catch (error) {
          if (error.status === 401) continue
          throw error
        }
        keep({ key: next, base })
        waiting.clear()
        return show()
      }
      throw wrongKey()
    },
    /** Apps the user can sign in to without registering anything at them first. */
    async search({ query }) {
      const to = check()
      const text = line(query, 60)
      if (!text) return { apps: [] }
      const found = await composio.toolkits(to, text)
      return {
        apps: found.filter(({ slug, composio_managed_auth_schemes: ways }) => APP.test(String(slug).toLowerCase()) && ways?.length > 0)
          .map(({ slug, name, meta }) => ({ id: slug.toLowerCase(), name: line(name, 60) || slug, about: line(meta?.description, 140) })).slice(0, 12),
      }
    },
    /** Returns the page where the user signs in. Nothing is connected until they do. */
    async connect({ app: id }) {
      const to = check()
      if (!APP.test(id ?? '')) throw invalid('Invalid data.')
      if (!find(id) && Object.keys(data.apps).length >= LIMITS.apps) throw new ChatError('limit', 'There are too many apps. Disconnect one first.')
      const toolkit = await composio.toolkit(to, id).catch((error) => {
        if (error.status === 404) throw new ChatError('not-found', 'Composio does not know this app.')
        throw error
      })
      if (!(toolkit.composio_managed_auth_schemes?.length > 0)) throw invalid('This app needs its own registration at Composio, which Meldbot does not support.')
      const { redirect_url: page, connected_account_id: account, expires_at: end } = await composio.link(to, await composio.authConfig(to, id), data.user)
      const url = URL.parse(String(page))
      // It opens in the user's own browser, so it must be Composio's.
      const own = url?.protocol === 'https:' && /(^|\.)composio\.dev$/.test(url.hostname)
      if (typeof account !== 'string' || !(own || url?.origin === to.base)) throw new ChatError('network', 'Composio has a problem right now. Try again in a moment.')
      const old = find(id)
      if (old?.pending) void composio.removeAccount(to, old.pending.account).catch(() => {})
      const until = Date.parse(end) || now() + 10 * 60 * 1000
      keepApp(id, { label: '', agents: [], ...old, name: line(toolkit.name, 60) || id, pending: { account, until } })
      return { url: url.href }
    },
    async disconnect({ app: id }) {
      const to = check()
      const app = find(id)
      if (!app) throw new ChatError('not-found', 'This app is no longer connected.')
      // First of all agents lose it, whatever Composio says.
      keepApp(id, { agents: [] })
      for (const account of [app.account, app.pending?.account]) {
        if (account) await composio.removeAccount(to, account).catch((error) => {
          if (error.status !== 404) throw error
        })
      }
      const { [id]: _, ...apps } = data.apps
      keep({ apps })
      return show()
    },
    /** One agent at a time, so that two devices do not undo each other's choices. */
    async allow({ app: id, agent, on, label }) {
      check()
      const app = find(id)
      if (!app) throw new ChatError('not-found', 'This app is no longer connected.')
      if (label !== undefined) keepApp(id, { label: line(label, LIMITS.label) })
      if (agent !== undefined) {
        const others = app.agents.filter((one) => one !== agent)
        if (!AGENT.test(agent) || others.length >= LIMITS.agents) throw invalid('Invalid data.')
        keepApp(id, { agents: on === true ? [...others, agent] : others })
      }
      return show()
    },

    held: ({ agent }) => (open() && data.key ? Object.keys(data.apps).filter((id) => allowed(agent, id)).map((id) => ({ id, name: data.apps[id].name })) : []),
    /** A few actions of an app. This reads only Composio's own catalog, so it is not in the log. */
    async find({ agent, app: id, query }, signal) {
      const to = check()
      if (!allowed(agent, id)) throw refuse('You have no such app.')
      const words = line(query, 200)
      let found = await composio.tools(to, id, words ? { query: words } : { important: 'true' }, signal)
      if (found.items.length === 0 && words) found = await composio.tools(to, id, { important: 'true' }, signal)
      const actions = []
      let size = 0
      for (const tool of found.items) {
        if (!belongs(tool, id)) continue
        const action = { action: tool.slug, [onlyReads(tool) ? 'reads' : 'asks']: true, about: line(tool.description, 400), input: brief(tool.input_parameters) }
        size += JSON.stringify(action).length
        // Always at least one, but a long one without its details.
        if (size > MAX_FOUND && actions.length > 0) return { actions, more: true }
        actions.push(action)
      }
      return { actions, more: found.more }
    },
    async prepare({ agent, asker, app: id, action, input }, signal) {
      const to = check()
      const app = allowed(agent, id)
      const who = { agent, ...(asker && { asker }) }
      if (!app) {
        note({ ...who, app: find(id)?.name ?? '', action: '', outcome: 'refused' })
        throw refuse('You have no such app.')
      }
      const slug = String(action ?? '').trim()
      const missing = () => refuse(`${app.name} has no such action. Look it up with find_app_action.`)
      if (!ACTION.test(slug)) throw missing()
      if (typeof input !== 'object' || !input || Array.isArray(input) || JSON.stringify(input).length > 1024 * 1024) throw refuse('`input` must be an object.')
      const tool = await composio.tool(to, slug.toUpperCase(), signal).catch((error) => {
        if ([400, 404, 410].includes(error.status)) throw missing()
        throw error
      })
      // An action of another app would borrow this one's permission.
      if (!belongs(tool, id) || typeof tool.version !== 'string') throw missing()
      const known = Object.keys(Object(tool.input_parameters?.properties))
      const wrong = Object.keys(input).filter((name) => !known.includes(name))
      const lacking = (tool.input_parameters?.required ?? []).filter((name) => input[name] === undefined)
      if (wrong.length > 0 || lacking.length > 0) {
        throw refuse([wrong.length > 0 && `The action has no input ${wrong.slice(0, 5).map((name) => `\`${line(name, 60)}\``).join(', ')}.`, lacking.length > 0 && `Missing: ${lacking.join(', ')}.`, `The input can have: ${known.join(', ') || 'nothing'}.`].filter(Boolean).join(' '))
      }
      const account = await accountOf(to, id, app.name, signal)
      const nickname = line(account.alias, 60) || line(account.word_id, 60) || account.id
      const plan = {
        who, app: id, account: find(id).account, slug: tool.slug, version: tool.version, changes: !onlyReads(tool), title: line(tool.name, 80) || tool.slug,
        // A copy as text, so that nothing can change it any more.
        input: JSON.stringify(input), at: now(),
      }
      for (const [old, { at }] of waiting) if (at < now() - KEEP || waiting.size >= MAX_WAITING) waiting.delete(old)
      const ticket = newId()
      waiting.set(ticket, plan)
      const { label, name } = find(id)
      return { ticket, name, account: label ? `${label} (${nickname})` : nickname, action: plan.slug, title: plan.title, changes: plan.changes, input: JSON.parse(plan.input) }
    },
    /** The user said no, or the reply ended first. */
    drop({ ticket, agent }) {
      const plan = waiting.get(ticket)
      if (plan?.who.agent !== agent) return {}
      waiting.delete(ticket)
      note({ ...plan.who, app: find(plan.app)?.name ?? '', action: plan.title, kind: 'change', outcome: 'refused' })
      return {}
    },
    async run({ ticket, agent }, signal) {
      const to = check()
      const plan = waiting.get(ticket)
      if (plan?.who.agent !== agent) throw refuse('There is nothing to run.')
      waiting.delete(ticket)
      const app = allowed(agent, plan.app)
      const entry = { ...plan.who, app: app?.name ?? find(plan.app)?.name ?? '', action: plan.title, kind: plan.changes ? 'change' : 'read' }
      // The user may have changed their mind about the agent or the account in the meantime.
      if (!app || app.account !== plan.account) {
        note({ ...entry, outcome: 'refused' })
        throw refuse('You have no such app.')
      }
      // In the log before anything happens; without a log entry nothing does.
      const end = note({ ...entry, outcome: 'running' })
      const { hide } = createMask([to.key])
      let answer
      try {
        answer = await composio.run(to, plan.slug, { account: plan.account, user: data.user, version: plan.version, input: JSON.parse(plan.input) }, signal)
      } catch (error) {
        end('failed')
        if (plan.changes && (!error.status || error.status >= 500 || [408, 413].includes(error.status))) {
          throw refuse(`${app.name} did not confirm it, so nobody knows whether it was done. Do not repeat it. Tell the user to check in ${app.name}.`)
        }
        if (![400, 403, 404, 408, 410, 413, 422].includes(error.status)) throw error
        await stillIn(to, plan.app, app.name, signal)
        return shorten(hide(line(error.detail, 2000)) || 'No reason was given.', false)
      }
      const ok = answer.successful === true
      end(ok ? 'done' : 'failed')
      if (!ok) await stillIn(to, plan.app, app.name, signal)
      const content = ok ? answer.data : answer.error ?? answer.data
      return shorten(hide(typeof content === 'string' ? content : JSON.stringify(content ?? null, null, 1)), ok)
    },
  }
}

const belongs = (tool, app) => typeof tool.slug === 'string' && ACTION.test(tool.slug) && tool.toolkit?.slug?.toLowerCase() === app
/** `cut` is how long the whole text was. */
const shorten = (text, ok) => ({ ok, text: text.slice(0, MAX_ANSWER), ...(text.length > MAX_ANSWER && { cut: text.length }) })
