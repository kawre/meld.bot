import type { Connection } from '../../src/lib/api.ts'
import { type Mirror, openMirror } from '../../src/lib/mirror.ts'
import type { ServerCache } from './cache.ts'
import type { createServers, Server } from './servers.ts'

/** `visit` rośnie z każdym otwarciem, także tego samego serwera. */
export type Session = { visit: number; server: Server; mirror: Mirror }
type Open = Session & { cache: ServerCache; connection: Connection }

type Options = {
  servers: ReturnType<typeof createServers>
  cacheOf(id: string): ServerCache
  fetch: typeof fetch
}

/** Jeden otwarty serwer: jego połączenie, lustro i pamięć powstają i znikają razem. */
export function createSession({ servers, cacheOf, fetch }: Options) {
  let opened: Open | null = null
  let visits = 0
  /** Otwieranie idzie po kolei: następny serwer czeka, aż poprzedni zapisze swoją pamięć. */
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

  return {
    read: (): Session | null => opened,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Otwiera wybrany serwer. Ten sam otwiera od nowa, np. z nowym kodem. */
    open: () => queue(async () => {
      await leave()
      const server = servers.current()
      const connection = { origin: server.url, password: await servers.codeOf(server.id), fetch }
      const cache = cacheOf(server.id)
      const mirror = await openMirror(cache, connection)
      mirror.start()
      show({ visit: ++visits, server, mirror, cache, connection })
    }),
    close: () => queue(leave),
    /** Nowy kod do otwartego serwera, jeszcze niesprawdzony. */
    async unlock(code: string) {
      if (!opened) return
      const { server, mirror, connection } = opened
      connection.password = code
      await servers.setCode(server.id, code)
      await mirror.refresh()
    },
    wake: () => opened?.mirror.wake(),
    flush: () => opened?.cache.flush(),
  }
}
