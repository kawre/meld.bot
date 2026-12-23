import type { createEntrance } from '../../core/entrance.js'
import { type Docs, HERE } from './cache.ts'

export type Server = { id: string; name: string; url: string }
/** Serwer, z którym jest połączenie. */
export type Found = Awaited<ReturnType<ReturnType<typeof createEntrance>['check']>>

const LIST = 'serwery'
/** Kod pierwszego serwera zostaje pod nazwą sprzed listy serwerów. */
const secretOf = (id: string) => (id === HERE ? 'meldbot.code' : `meldbot.code.${id}`)
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

type Options = {
  docs: Pick<Docs, 'getItem' | 'setItem'>
  /** Systemowy sejf na kody. */
  secrets: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void> }
  entrance: ReturnType<typeof createEntrance>
  /** Adres serwera, z którego przyszła aplikacja. */
  origin: string
  /** Usuwa z telefonu kopię rozmów serwera. */
  erase(id: string): Promise<void>
}

/** Lista serwerów na telefonie. Każdy ma własny kod, a trafia tu dopiero wtedy, gdy kod pasuje. */
export function createServers({ docs, secrets, entrance, origin: first, erase }: Options) {
  const here: Server = { id: HERE, name: new URL(first).host, url: first }
  /** `gone`: pierwszy serwer usunięto z listy. */
  let saved: { current: string; list: Server[]; gone?: boolean } = { current: HERE, list: [here] }
  const listeners = new Set<() => void>()
  /** Bez działającego sejfu kod trzeba podać po następnym uruchomieniu. */
  const codes = new Map<string, string>()

  const all = () => saved.list
  // Otwartego serwera nie da się usunąć, więc lista nigdy nie jest pusta.
  const current = () => saved.list.find(({ id }) => id === saved.current) ?? saved.list[0]
  async function save(next: typeof saved) {
    saved = next
    for (const listener of listeners) listener()
    await docs.setItem(LIST, JSON.stringify(next)).catch(() => {})
  }
  const codeOf = async (id: string) => codes.get(id) ?? (await secrets.get(secretOf(id)).catch(() => null)) ?? ''
  async function setCode(id: string, code: string) {
    codes.set(id, code)
    await secrets.set(secretOf(id), code).catch(() => {})
  }

  return {
    all, current, codeOf,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** @param scanned kod z linku, którym otwarto aplikację; zawsze jest od pierwszego serwera */
    async load(scanned?: string) {
      try {
        saved = { ...saved, ...JSON.parse((await docs.getItem(LIST)) ?? '{}') }
      } catch {
        // Zostaje sam pierwszy serwer.
      }
      // Jego adres zmienia się razem z siecią, więc liczy się ten, spod którego teraz przyszła aplikacja.
      const known = saved.list.find(({ id }) => id === HERE)
      if (known) saved = { ...saved, list: saved.list.map((server) => (server === known ? { ...known, url: first } : server)) }
      else if (!saved.gone) saved = { ...saved, list: [here, ...saved.list] }
      if (!scanned) return
      // Expo Go podaje ten sam link przy każdym otwarciu, więc tylko nowy kod wybiera ten serwer.
      if (scanned === (await codeOf(HERE))) return
      await setCode(HERE, scanned)
      if (saved.gone || saved.current !== HERE) await save({ current: HERE, list: saved.gone ? [here, ...saved.list] : saved.list })
    },
    check: entrance.check,
    scan: entrance.scan,
    /** Zapisuje i wybiera serwer dopiero wtedy, gdy kod pasuje. */
    async connect(url: string, code: string) {
      const origin = await entrance.enter(url, code)
      const known = saved.list.find((server) => server.url === origin)
      const server = known ?? (origin === first ? here : { id: newId(), name: new URL(origin).host, url: origin })
      await setCode(server.id, code)
      await save({ current: server.id, list: known ? saved.list : [...saved.list, server], gone: saved.gone && server !== here })
    },
    pick: (id: string) => save({ ...saved, current: id }),
    /** Serwer sam mówi, jak się nazywa. */
    async rename(id: string, name: string) {
      if (saved.list.some((server) => server.id === id && server.name !== name)) {
        await save({ ...saved, list: saved.list.map((server) => (server.id === id ? { ...server, name } : server)) })
      }
    },
    /** Znika z listy razem z kodem i kopią rozmów. Rozmowy zostają na serwerze. */
    async remove(id: string) {
      if (id === current().id) throw new Error('To jest otwarty serwer. Najpierw wybierz inny.')
      await save({ ...saved, list: saved.list.filter((server) => server.id !== id), gone: saved.gone || id === HERE })
      await erase(id).catch(() => {})
      // Expo Go i tak poda kod pierwszego serwera przy następnym otwarciu; po nim poznamy, że to stary link.
      if (id === HERE) return
      codes.delete(id)
      await secrets.remove(secretOf(id)).catch(() => {})
    },
  }
}
