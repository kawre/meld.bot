// The HTTP adapter: turns interface requests into commands for the shared server, and its changes into an event stream.
import { createHash, timingSafeEqual } from 'node:crypto'
import os from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { isLocal } from '../core/chat.js'
import { ChatError } from '../core/ports.js'
import app from '../package.json' with { type: 'json' }
import { createLogos } from './logos.js'

/** Grows when an older interface no longer fits the server. */
const API = 1
const MAX_BODY = 60 * 1024 * 1024
/** Silence longer than this means the connection is dead (the interface waits slightly longer). */
const BEAT = 15_000
/** This many events can wait for a slow device. After that it reconnects and gets just the result. */
const MAX_WAITING = 500
const STATUS = { invalid: 400, locked: 400, 'wrong-password': 400, forbidden: 403, 'not-found': 404, conflict: 409, limit: 429, setup: 503, missing: 503 }

const STREAM = { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status, code, error) => json({ code, error }, status)

/**
 * The door a request came through; identity is checked by `guard`.
 * @typedef {object} Door
 * @property {boolean} [safe] nobody on the way can read or alter the data, so a command can be allowed from here
 * @property {boolean} [locked] a password is needed to enter
 * @typedef {(req: Request, door?: Door) => Promise<Response>} Handle
 */

/**
 * @param {object} options
 * @param {ReturnType<import('./viewer.js').createViewer>} [options.view] the browser on the agent's separate computer, if it has one
 * @param {ReturnType<import('../core/memory.js').createMemory>} [options.memory]
 * @param {ReturnType<import('../core/papers.js').createPapers>} [options.papers] PDFs attached to messages
 * @param {ReturnType<import('./updates.js').createUpdates>} [options.updates] the host updates this server when asked
 * @param {ReturnType<import('../core/files.js').createFiles>} [options.files] what the agent keeps for itself and the user
 * @param {ReturnType<import('./vault.js').openTokens>} [options.vaulted] the private tokens and the connected apps the agent may use
 * @param {ReturnType<import('../core/flows.js').createFlows>} [options.flows] workflows
 * @param {ReturnType<import('../core/scheduler.js').createScheduler>} [options.schedules] what starts by itself
 * @param {ReturnType<import('./adapters.js').openAdapters>} [options.adapters] other programs with coding agents
 * @param {ReturnType<import('./dictation.js').openDictation>} [options.dictation]
 * @param {ReturnType<import('./speech.js').openSpeech>} [options.speech]
 * @returns {Handle}
 */
export function createApi({ hub, chat, memory, papers, media, view, updates, files, vaulted, flows, schedules, devices, adapters, dictation, speech, push, serverUrl, serverName = os.hostname(), build, modes = true, logos = createLogos() }) {
  const status = ({ safe = true, locked = false }) =>
    ({ ...chat.status(), ...(serverUrl?.startsWith('https://') && { httpsOrigin: serverUrl }), name: serverName, editable: chat.editable, locked: false, protected: locked, safe, ...(devices && { devices: true }), browser: Boolean(view), desktop: Boolean(view), reactions: true, nested: true, notes: Boolean(memory), modes, chatModels: chat.editable, stepModels: chat.editable, workflows: Boolean(flows), schedules: Boolean(schedules), updates: Boolean(updates?.available()), build: build?.(), files: files?.state(), vault: vaulted?.place, apps: vaulted?.place, adapters: Boolean(adapters), ...(dictation && { dictation: dictation.ready() }), ...(speech && { speech: speech.ready() }), ...(push && { push: push.key, pushLevels: true }) })
  const update = async (state) => ({ current: app.version, latest: await updates.latest(), ...state })

  const threadOf = (id) => {
    const chat = hub.look(id)
    if (!chat || chat.workflow) throw new ChatError('not-found', 'This chat no longer exists. It may have been deleted on another device.')
    return chat.id
  }

  const tokens = vaulted?.tokens
  const apps = vaulted?.apps

  const commands = {
    ...(devices && {
      'device-connect': (body, door) => {
        if (!door.locked) throw new ChatError('invalid', 'Invalid data.')
        if (door.auth !== 'master' && door.auth !== 'pair') throw new ChatError('forbidden', 'Access denied.')
        return devices.enroll(body.name ?? door.client)
      },
      'device-pair': (_body, door) => {
        if (!door.locked) throw new ChatError('invalid', 'Invalid data.')
        return devices.pair()
      },
      'device-revoke': ({ id }, door, current) => {
        if (door.locked && !current && door.auth !== 'master') throw new ChatError('forbidden', 'Access denied.')
        return devices.revoke(current, id)
      },
    }),
    ...(tokens && {
      'token-save'(body, { safe = true }) {
        // In a container the door cannot tell; there the address of the server is already an encrypted one.
        if (body.value && !safe && vaulted.place === 'here') throw new ChatError('forbidden', 'This network is not encrypted, so add tokens in the app on your computer.')
        return tokens.save(body)
      },
      'token-enter'({ id, value }, { safe = true }) {
        if (!safe) throw new ChatError('forbidden', 'This network is not encrypted, so add tokens in the app on your computer.')
        return hub.enterToken({ id, value })
      },
      'token-remove': ({ id, rev }) => tokens.remove({ id, rev }),
      'token-reset': () => tokens.reset(),
    }),
    ...(apps && {
      'app-key'({ key }, { safe = true }) {
        if (key && !safe && vaulted.place === 'here') throw new ChatError('forbidden', 'This network is not encrypted, so add the key in the app on your computer.')
        return apps.key({ key })
      },
      'app-search': ({ query }) => apps.search({ query }),
      'app-connect': ({ app }) => apps.connect({ app }),
      'app-disconnect': ({ app }) => apps.disconnect({ app }),
      'app-allow': ({ app, agent, on, label }) => apps.allow({ app, agent, on, label }),
    }),
    ...(adapters && {
      'adapter-save': (body) => adapters.save(body),
      'adapter-remove': ({ id }) => adapters.remove({ id }),
      'adapter-sign-in': ({ id }) => adapters.signIn({ id }),
      'adapter-finish': ({ id, answer }) => adapters.finish({ id, answer }),
    }),
    ...(dictation && {
      'dictation-save'(body, { safe = true }) {
        if (body.key && !safe && vaulted?.place !== 'apart') throw new ChatError('forbidden', 'This network is not encrypted, so add the key in the app on your computer.')
        const saved = dictation.save(body)
        hub.refresh()
        return saved
      },
      'dictation-models'(body, { safe = true }) {
        if (body.key && !safe && vaulted?.place !== 'apart') throw new ChatError('forbidden', 'This network is not encrypted, so add the key in the app on your computer.')
        return dictation.models(body)
      },
      'dictation-remove'() {
        const saved = dictation.remove()
        hub.refresh()
        return saved
      },
      transcribe: ({ data }) => dictation.transcribe({ data }),
      'dictation-live': ({ id, seq, data, end }) => dictation.live({ id, seq, data, end }),
    }),
    ...(speech && {
      'speech-save'(body, { safe = true }) {
        if (body.key && !safe && vaulted?.place !== 'apart') throw new ChatError('forbidden', 'This network is not encrypted, so add the key in the app on your computer.')
        const saved = speech.save(body)
        hub.refresh()
        return saved
      },
      'speech-voices'(body, { safe = true }) {
        if (body.key && !safe && vaulted?.place !== 'apart') throw new ChatError('forbidden', 'This network is not encrypted, so add the key in the app on your computer.')
        return speech.voices(body)
      },
      'speech-sample'(body, { safe = true }) {
        if (body.key && !safe && vaulted?.place !== 'apart') throw new ChatError('forbidden', 'This network is not encrypted, so add the key in the app on your computer.')
        return speech.sample(body)
      },
      'speech-remove'() {
        const saved = speech.remove()
        hub.refresh()
        return saved
      },
      async speak({ text }) {
        const before = speech.ready()
        const sound = await speech.speak({ text })
        if (speech.ready() !== before) hub.refresh()
        return sound
      },
    }),
    ...(view && { 'browser-control'(body, { safe = true }) {
      if (!safe) throw new ChatError('forbidden', 'This network is not encrypted, so allow it in the app on your computer.')
      return view.control(body)
    }, 'desktop-input'(body, { safe = true }) {
      if (!safe) throw new ChatError('forbidden', 'This network is not encrypted, so allow it in the app on your computer.')
      return view.input(body)
    } }),
    ...(updates && { update() {
      if (!updates.available()) throw new ChatError('missing', 'This server cannot update itself.')
      return update(updates.ask())
    } }),
    ...(push && {
      'push-save': (body, _door, current) => push.save(body, current),
      'push-remove': (body) => push.remove(body),
    }),
    ...(papers && { 'read-pdf'({ data, password }) {
      if (typeof data !== 'string') throw new ChatError('invalid', 'Invalid data.')
      return papers.add(Buffer.from(data, 'base64'), password)
    } }),
    ...(files && {
      'file-add': ({ agent, name, data }) => {
        if (typeof data !== 'string') throw new ChatError('invalid', 'Invalid data.')
        return files.add(agent, name, Buffer.from(data, 'base64'))
      },
      'file-remove': ({ agent, id }) => files.remove(agent, id),
      'file-clear': ({ agent }) => files.clear(agent),
    }),
    ...(flows && {
      'workflow-create': ({ id, name }) => hub.addWorkflow({ id, name }),
      // Who made the change comes from here, never from the request.
      'workflow-edit': ({ id, rev, ops }) => ({ workflow: flows.edit({ id, rev, ops }) }),
      'workflow-write': async ({ id, files, before }) => ({ workflow: await flows.write({ id, files, before }, 'user') }),
      'workflow-retry': ({ run }) => flows.retry({ run }),
      'workflow-remove': (body) => hub.removeWorkflow(body),
      'workflow-run': (body) => flows.start(body),
      'workflow-stop': (body) => flows.stop(body),
      'workflow-answer': (body) => flows.answer(body),
    }),
    ...(schedules && {
      'schedule-save': (body) => {
        schedules.save(body)
        flows.trust(body.id)
      },
      'schedule-remove': (body) => schedules.remove(body),
    }),
    send(body, { safe = true }) {
      schedules?.locate(body.zone)
      return hub.send({ ...body, safe })
    },
    choose: hub.choose,
    stop: hub.stop,
    react: hub.react,
    retry: hub.retry,
    edit: hub.edit,
    branch: hub.branch,
    picture: hub.picture,
    rename: hub.rename,
    'thread-create': hub.create,
    'thread-change': hub.change,
    'thread-order': hub.arrange,
    access: (body, { safe = true }) => hub.access(body, safe),
    'chat-model': hub.pickModel,
    read: hub.read,
    seen: hub.seen,
    remove: hub.remove,
    restore: hub.restore,
    archive: hub.archive,
    report: ({ chat }) => hub.report({ chat }),
    'start-fresh': hub.fresh,
    'keep-name': hub.keepName,
    ...(memory && {
      memory: (body) => memory.save(body),
      'memory-forget': (body) => memory.forgetFacts(body),
      'thread-notes': ({ chat, ...notes }) => memory.saveNotes(threadOf(chat), notes),
    }),
    download: ({ provider }) => chat.download(provider),
    'sign-in': ({ provider }) => chat.signIn(provider).start(),
    'sign-in-state': ({ provider }) => ({ state: chat.signIn(provider).state() }),
    'sign-in-code': ({ provider, code }) => chat.signIn(provider).enter(code),
    adopt: (body) => hub.adopt(body),
    answer(body, { safe = true }) {
      if (body.answer && !safe) throw new ChatError('forbidden', 'This network is not encrypted, so allow it in the app on your computer.')
      hub.approve(body)
    },
    settings(body, door) {
      if (body.shared) hub.share(body.shared)
      else if (body.agents) hub.assign(body.agents)
      else hub.configure(body)
      return status(door)
    },
  }

  async function handle(req, door = {}) {
    const url = new URL(req.url)
    const [, , name, id, item] = url.pathname.split('/')
    try {
      if (req.method === 'GET' && name === 'info') return json({ app: 'meldbot', version: app.version, api: API })
      const current = door.device
      const client = req.headers.get('x-meldbot-client')
      if (req.method === 'GET') {
        if (name === 'devices' && devices) return json(devices.list(current))
        if (name === 'status') return json(status(door))
        if (name === 'providers') return json(await chat.describe(id))
        if (name === 'limits') return json(await chat.limits(id))
        if (name === 'pdf' && papers) return pdf(papers.file(id ?? ''))
        if (name === 'image' && media) return storedImage(media.readAsync ? await media.readAsync(id ?? '') : media.read(id ?? ''))
        if (name === 'events') {
          if (current) devices?.touch(current, client)
          const open = (signal) => watch(hub, url.searchParams, signal ? AbortSignal.any([req.signal, signal]) : req.signal)
          return current && devices ? await devices.connect(current, true, open) : open()
        }
        if (name === 'update' && updates?.available()) return json(await update(updates.state()))
        if (name === 'memory' && memory) return json(memory.show())
        if (name === 'thread-notes' && memory) return json(memory.notes(threadOf(id)))
        if (name === 'files' && files) return download(files.open(id, item))
        if (name === 'tokens' && tokens) return json(await tokens.show())
        if (name === 'apps' && apps) return json(await apps.show())
        if (name === 'adapters' && adapters) return json(adapters.show())
        if (name === 'dictation' && dictation) return json(dictation.show())
        if (name === 'speech' && speech) return json(speech.show())
        if (name === 'app-logo' && apps) return json({ logo: await logos(id) })
        if ((name === 'browser' || name === 'desktop') && view) {
          const open = signal => relay(name === 'desktop' ? view.desktop : view, url.searchParams, signal ? AbortSignal.any([req.signal, signal]) : req.signal)
          return current && devices ? await devices.connect(current, false, open) : await open()
        }
      }
      if (req.method !== 'POST' || id !== undefined || !Object.hasOwn(commands, name)) {
        return fail(404, 'not-found', 'There is no such address.')
      }
      // Requiring JSON blocks requests from foreign pages (the browser would have to ask for CORS first).
      if (!req.headers.get('content-type')?.startsWith('application/json')) return fail(415, 'invalid', 'Expected JSON data.')
      const body = await req.json().catch(() => null)
      if (typeof body !== 'object' || !body) return fail(400, 'invalid', 'Invalid data.')
      return json((await commands[name](body, { ...door, client }, current)) ?? {})
    } catch (error) {
      if (error instanceof ChatError) return fail(STATUS[error.code] ?? 502, error.code, error.message)
      console.error(error)
      return fail(500, 'server', 'Application error. Try again.')
    }
  }
  // A test checks that core/access.js knows each of them.
  return Object.assign(handle, { commands: Object.keys(commands) })
}

/** The file as it was attached. It is marked for saving, so that nothing inside it runs as a part of Meldbot. */
const pdf = (data) => new Response(data, {
  headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' },
})

function storedImage(entry) {
  if (!entry) throw new ChatError('not-found', 'This image was removed from the server.')
  return new Response(entry.data, {
    headers: {
      'content-type': entry.type,
      'content-length': String(entry.data.length),
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=31536000, immutable',
    },
  })
}

/** Always as a download: a file may hold a page or a script, and it must never run at the app's address. */
function download({ file, data }) {
  const plain = file.name.replace(/[^\w. ()-]/g, '_')
  const full = encodeURIComponent(file.name).replace(/['()*]/g, (sign) => `%${sign.charCodeAt(0).toString(16)}`)
  return new Response(data, { headers: {
    'content-type': file.kind === 'image' ? file.type : 'text/plain; charset=utf-8',
    'content-length': String(data.length),
    'content-disposition': `attachment; filename="${plain}"; filename*=UTF-8''${full}`,
    'content-security-policy': "default-src 'none'; sandbox",
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  } })
}

const SSE_ENCODER = new TextEncoder()
const SSE_BEAT = SSE_ENCODER.encode(':\n\n')
const ENCODED_EVENTS = new WeakMap()
function encodeEvent(event) {
  let bytes = ENCODED_EVENTS.get(event)
  if (!bytes) {
    bytes = SSE_ENCODER.encode(`data: ${JSON.stringify(event)}\n\n`)
    ENCODED_EVENTS.set(event, bytes)
  }
  return bytes
}

/** First everything the device does not have, then live changes. */
function watch(hub, query, signal) {
  let leave
  let beat
  const close = () => {
    clearInterval(beat)
    leave?.()
  }
  const stream = new ReadableStream({
    start(controller) {
      const end = () => {
        close()
        try {
          controller.close()
        } catch {}
      }
      if (signal?.aborted) return end()
      signal?.addEventListener('abort', end, { once: true })
      const send = (bytes) => (controller.desiredSize < -MAX_WAITING ? end() : controller.enqueue(bytes))
      const tell = (event) => (event ? send(encodeEvent(event)) : end())
      const since = query.get('since')
      tell(hub.snapshot(query.get('store'), since ? Number(since) : NaN))
      leave = hub.subscribe(tell)
      beat = setInterval(() => send(SSE_BEAT), BEAT)
      beat.unref?.()
    },
    cancel: close,
  })
  return new Response(stream, { headers: STREAM })
}

/** The live view of the agents' browser. The next change is taken only when the device has received the previous one. */
async function relay(view, query, signal) {
  const gone = new AbortController()
  const place = { chat: query.get('chat') ?? '', agent: query.get('agent') ?? undefined }
  const events = await view(place, AbortSignal.any([signal, gone.signal]))
  const encoder = new TextEncoder()
  let next
  const stream = new ReadableStream({
    async pull(controller) {
      if (!next) {
        next = events.next()
        // After the device leaves, nobody waits for it.
        next.catch(() => {})
      }
      let timer
      const beat = new Promise((resolve) => (timer = setTimeout(resolve, BEAT)))
      const result = await Promise.race([next, beat]).finally(() => clearTimeout(timer))
      if (!result) return controller.enqueue(encoder.encode(':\n\n'))
      next = undefined
      if (result.done) controller.close()
      else controller.enqueue(encoder.encode(`data: ${JSON.stringify(result.value)}\n\n`))
    },
    cancel: () => gone.abort(),
  }, { highWaterMark: 0 })
  return new Response(stream, { headers: STREAM })
}

const same = (a, b) => {
  const hash = (value) => createHash('sha256').update(value).digest()
  return timingSafeEqual(hash(a), hash(b))
}

const decode = (value) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * Checks the password. Without one, only the same computer is let in. Anyone may know the server version.
 * @param {Handle} handle
 * @returns {Handle & {refuse(req: Request): Promise<Response | undefined>}}
 */
export const guard = (handle, { password, devices } = {}) => {
  async function inspect(req, consume) {
    const url = new URL(req.url)
    if (url.pathname === '/api/info' && req.method === 'GET') return {}
    if (!password) {
      return isLocal(url)
        ? {}
        : { response: fail(403, 'forbidden', 'Access from another computer requires a password on the server.') }
    }
    const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
    if (given) {
      const device = await devices?.authenticate(given)
      if (device) return { device, auth: 'device' }
      if (same(encodeURIComponent(password), given)) return { auth: 'master' }
      if (url.pathname === '/api/device-connect' && req.method === 'POST') {
        const code = decode(given)
        const paired = consume ? await devices?.claimPair(code) : await devices?.hasPair(code)
        if (paired) return { auth: 'pair' }
      }
      await wait(1000)
    }
    return { response: fail(401, 'password', 'Enter the access code.') }
  }
  const refuse = async (req) => (await inspect(req, false)).response
  const check = (req) => inspect(req, false)
  const guarded = async (req, door, checked) => {
    const verified = checked && ['GET', 'HEAD'].includes(req.method) ? checked : await inspect(req, true)
    if (verified.response) return verified.response
    return handle(req, {
      ...door,
      locked: Boolean(password),
      ...(verified.device && { device: verified.device }),
      ...(verified.auth && { auth: verified.auth }),
    })
  }
  return Object.assign(guarded, { refuse, check })
}

/** A connection from the same computer or over Tailscale, which encrypts by itself. HTTPS ends on this same computer. */
export const isPrivate = (address = '') => {
  const ip = address.replace(/^::ffff:/, '')
  const [a, b] = ip.split('.').map(Number)
  return a === 127 || ip === '::1' || (a === 100 && b >= 64 && b < 128) || ip.startsWith('fd7a:115c:a1e0:')
}

export const doorAt = (published) => ({ socket }) => ({ safe: isPrivate(published || socket.localAddress) })

/**
 * Attaches the API to a Node.js HTTP server (`next` gets everything outside /api/).
 * @param {Handle & {refuse?(req: Request): Promise<Response | undefined>}} handle
 * @param {(req: import('node:http').IncomingMessage) => Door} [doorOf]
 */
export const toMiddleware = (handle, doorOf = doorAt()) => async (req, res, next) => {
  if (!req.url.startsWith('/api/')) return next()
  const gone = new AbortController()
  res.on('close', () => gone.abort())
  try {
    const url = new URL(req.url, `${req.socket.encrypted ? 'https' : 'http'}://${req.headers.host || 'invalid'}`)
    const options = {
      method: req.method,
      headers: Object.entries(req.headers).filter(([name]) => ['authorization', 'content-type', 'user-agent', 'x-meldbot-client'].includes(name)),
      signal: gone.signal,
    }
    const checked = handle.check ? await handle.check(new Request(url, options)) : undefined
    let response = checked ? checked.response : await handle.refuse?.(new Request(url, options))
    if (!response) {
      if (Number(req.headers['content-length'] ?? 0) > MAX_BODY) return tooLarge(res)
      const chunks = []
      let size = 0
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        for await (const chunk of req) {
          size += chunk.length
          if (size > MAX_BODY) return tooLarge(res)
          chunks.push(chunk)
        }
      }
      response = await handle(new Request(url, { ...options, body: chunks.length ? Buffer.concat(chunks) : undefined }), doorOf(req), checked)
    }
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.flushHeaders()
    if (!response.body) return res.end()
    const reader = response.body.getReader()
    const leave = () => void reader.cancel().catch(() => {})
    // The event stream never ends by itself, so a disconnected device has to be unsubscribed.
    if (gone.signal.aborted) return leave()
    gone.signal.addEventListener('abort', leave, { once: true })
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!res.write(value)) await new Promise((resolve) => {
        res.once('drain', resolve)
        res.once('close', resolve)
      })
    }
    res.end()
  } catch {
    if (res.headersSent) res.destroy()
    else res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"Server error."}')
  }
}

function tooLarge(res) {
  res.writeHead(413, { 'content-type': 'application/json', connection: 'close' })
  res.end(JSON.stringify({ code: 'invalid', error: 'The message with its attachments is too large.' }))
}
