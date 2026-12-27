import type { Connection } from '../../src/lib/api.ts'
import { type Mirror, openMirror } from '../../src/lib/mirror.ts'
import type { ServerCache } from './cache.ts'
import type { createServers, Server } from './servers.ts'

/** `visit` grows with every opening, even of the same server. */
export type Session = { visit: number; server: Server; mirror: Mirror; connection: Connection }
type Open = Session & { cache: ServerCache }

type Options = {
  servers: ReturnType<typeof createServers>
  cacheOf(id: string): ServerCache
  fetch: typeof fetch
  clientName?: string
}

/** One open server: its connection, mirror and storage come and go together. */
export function createSession({ servers, cacheOf, fetch, clientName }: Options) {
  let opened: Open | null = null
  let visits = 0
  /** Openings go one after another: the next server waits until the previous one has saved its storage. */
  let turn = Promise.resolve()
  const listeners = new Set<() => void>()
  function show(next: Open | null) {
    opened = next
    for (const listener of listeners) listener()
  }
  async function leave() {
    if (!opened) return
    const { mirror, cache } = opened
    show(null)
    mirror.close()
    await cache.flush()
  }
  const queue = (job: () => Promise<void>) => (turn = turn.catch(() => {}).then(job))

  async function open() {
    await leave()
    const server = servers.current()
    if (!server) return
    const connection: Connection = {
      origin: server.url,
      password: server.locked ? '' : await servers.codeOf(server.id),
      fetch,
      clientName,
      onToken: (token) => { if (opened?.connection === connection) void servers.saveCode(server.id, token) },
    }
    const cache = cacheOf(server.id)
    const mirror = await openMirror(server.locked ? { load: async () => ({}), save() {} } : cache, connection)
    if (!server.locked) mirror.start()
    show({ visit: ++visits, server, mirror, cache, connection })
  }

  return {
    read: (): Session | null => opened,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Opens the picked server. Opens the same one afresh, e.g. with a new code. */
    open: () => queue(open),
    /** Removes a server. The open one is left first, so it cannot save its copy again, and the next one from the list opens. */
    remove: (id: string) => queue(async () => {
      const isOpen = servers.current()?.id === id
      if (isOpen) await leave().catch(() => {})
      await servers.remove(id)
      if (isOpen) await open()
    }),
    close: () => queue(leave),
    wake: () => opened?.mirror.wake(),
    flush: () => opened?.cache.flush(),
  }
}
