import type { createEntrance } from '../../core/entrance.js'
import { type Docs, HERE } from './cache.ts'

export type Server = {
  id: string
  /** How the server introduces itself. */
  name: string
  /** The name given by the user, only on this phone. */
  label?: string
  url: string
  locked?: boolean
}
export const titleOf = ({ label, name }: Server) => label ?? name
/** The server we are connected to. */
export type Found = Awaited<ReturnType<ReturnType<typeof createEntrance>['check']>>

/** The stored name stays Polish: under a new one, phones would lose their servers. */
const LIST = 'serwery'
/** The first server's code keeps its name from before the server list. */
const secretOf = (id: string) => (id === HERE ? 'meldbot.code' : `meldbot.code.${id}`)
const SCANNED = 'meldbot.scanned'
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

type Options = {
  docs: Pick<Docs, 'getItem' | 'setItem'>
  /** The system vault for codes. */
  secrets: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void> }
  entrance: ReturnType<typeof createEntrance>
  /** Address of the server the app came from. */
  origin: string
  /** Deletes the server's copy of chats from the phone. */
  erase(id: string): Promise<void>
}

/** The server list on the phone. Each has its own code and gets here only once the code matches. */
export function createServers({ docs, secrets, entrance, origin: first, erase }: Options) {
  const here: Server = { id: HERE, name: new URL(first).host, url: first }
  /** `gone`: the first server was removed from the list. */
  let saved: { current: string; list: Server[]; gone?: boolean } = { current: HERE, list: [here] }
  const listeners = new Set<() => void>()
  /** Without a working vault the code must be entered again after the next start. */
  const codes = new Map<string, string>()

  const all = () => saved.list
  /** Missing once every server has been removed. */
  const current = (): Server | undefined => saved.list.find(({ id }) => id === saved.current) ?? saved.list[0]
  const notify = () => {
    for (const listener of listeners) listener()
  }
  async function save(next: typeof saved) {
    saved = next
    notify()
    await docs.setItem(LIST, JSON.stringify(next)).catch(() => {})
  }
  const codeOf = async (id: string) => codes.get(id) ?? (await secrets.get(secretOf(id)).catch(() => null)) ?? ''
  async function setCode(id: string, code: string) {
    codes.set(id, code)
    await secrets.set(secretOf(id), code).catch(() => {})
  }

  return {
    all, current, codeOf,
    titleOf(id?: string) {
      const server = saved.list.find((one) => one.id === id)
      return server ? titleOf(server) : ''
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** @param scanned the code from the link that opened the app; it is always from the first server */
    async load(scanned?: string) {
      try {
        saved = { ...saved, ...JSON.parse((await docs.getItem(LIST)) ?? '{}') }
      } catch {
        // Only the first server remains.
      }
      // Its address changes with the network, so the one the app has just come from is what counts.
      const known = saved.list.find(({ id }) => id === HERE)
      if (known) saved = { ...saved, list: saved.list.map((server) => (server === known ? { ...known, url: first } : server)) }
      else if (!saved.gone) saved = { ...saved, list: [here, ...saved.list] }
      notify()
      if (!scanned || known?.locked) return
      // Expo Go passes the same link on every opening, so only a new code selects this server.
      if (scanned === (await codeOf(HERE)) || scanned === (await secrets.get(SCANNED).catch(() => null))) return
      await secrets.set(SCANNED, scanned).catch(() => {})
      await setCode(HERE, scanned)
      if (saved.gone || saved.current !== HERE) await save({ current: HERE, list: saved.gone ? [here, ...saved.list] : saved.list })
    },
    check: entrance.check,
    scan: entrance.scan,
    /** Saves and selects the server only once the code matches. */
    async connect(url: string, code: string) {
      const { origin, token } = await entrance.enter(url, code)
      const known = saved.list.find((server) => server.url === origin)
      const server = known ?? (origin === first ? here : { id: newId(), name: new URL(origin).host, url: origin })
      await setCode(server.id, token)
      const list = known ? saved.list.map(item => item === known && item.locked ? { ...item, locked: undefined } : item) : [...saved.list, server]
      await save({ current: server.id, list, gone: saved.gone && server !== here })
    },
    async saveCode(id: string, code: string) {
      if (code) await setCode(id, code)
      else {
        codes.delete(id)
        await secrets.remove(secretOf(id)).catch(() => {})
      }
    },
    /** A locked server needs a successful sign-in before its offline copy can be opened. */
    async lock() {
      const id = current()?.id
      if (!id) return
      const next = { ...saved, list: saved.list.map(s => s.id === id ? { ...s, locked: true } : s) }
      await docs.setItem(LIST, JSON.stringify(next))
      saved = next
      codes.delete(id)
      await secrets.remove(secretOf(id)).catch(() => {})
      notify()
    },
    pick: (id: string) => save({ ...saved, current: id }),
    /** The server says itself what it is called. */
    async rename(id: string, name: string) {
      if (saved.list.some((server) => server.id === id && server.name !== name)) {
        await save({ ...saved, list: saved.list.map((server) => (server.id === id ? { ...server, name } : server)) })
      }
    },
    /** The user's own name for a server. An empty one brings back the server's name. */
    async label(id: string, text: string) {
      const label = text.trim().slice(0, 60) || undefined
      await save({ ...saved, list: saved.list.map((server) => (server.id === id ? { ...server, label } : server)) })
    },
    /** Disappears from the list along with its code and copy of chats. The chats stay on the server. The open one goes through the session. */
    async remove(id: string) {
      const list = saved.list.filter((server) => server.id !== id)
      await save({ current: saved.current === id ? (list[0]?.id ?? '') : saved.current, list, gone: saved.gone || id === HERE })
      await erase(id).catch(() => {})
      // Expo Go will pass the first server's code again on the next opening anyway; that is how we know it is an old link.
      if (id === HERE) return
      codes.delete(id)
      await secrets.remove(secretOf(id)).catch(() => {})
    },
  }
}
