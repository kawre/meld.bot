import type { createEntrance } from '../../core/entrance.js'
import { type Docs, HERE } from './cache.ts'

export type Server = { id: string; name: string; url: string }
/** Serwer, z którym jest połączenie. */
export type Found = Awaited<ReturnType<ReturnType<typeof createEntrance>['check']>>

const LIST = 'serwery'
/** Kod komputera zostaje pod nazwą sprzed listy serwerów. */
const secretOf = (id: string) => (id === HERE ? 'meldbot.code' : `meldbot.code.${id}`)
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

type Options = {
  docs: Pick<Docs, 'getItem' | 'setItem'>
  /** Systemowy sejf na kody. */
  secrets: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void> }
  entrance: ReturnType<typeof createEntrance>
  /** Adres komputera, z którego przyszła aplikacja. */
  computer: string
  /** Usuwa z telefonu kopię rozmów serwera. */
  erase(id: string): Promise<void>
}

/** Lista serwerów na telefonie. Każdy ma własny kod, a trafia tu dopiero wtedy, gdy kod pasuje. */
export function createServers({ docs, secrets, entrance, computer, erase }: Options) {
  const here: Server = { id: HERE, name: 'Twój komputer', url: computer }
  let saved: { current: string; list: Server[] } = { current: HERE, list: [] }
  /** Bez działającego sejfu kod trzeba podać po następnym uruchomieniu. */
  const codes = new Map<string, string>()

  const all = () => [here, ...saved.list]
  const current = () => all().find(({ id }) => id === saved.current) ?? here
  async function save(next: typeof saved) {
    saved = next
    await docs.setItem(LIST, JSON.stringify(next)).catch(() => {})
  }
  const codeOf = async (id: string) => codes.get(id) ?? (await secrets.get(secretOf(id)).catch(() => null)) ?? ''
  async function setCode(id: string, code: string) {
    codes.set(id, code)
    await secrets.set(secretOf(id), code).catch(() => {})
  }

  return {
    all, current, codeOf, setCode,
    /** @param scanned kod z linku, którym otwarto aplikację; zawsze jest od komputera */
    async load(scanned?: string) {
      try {
        saved = { ...saved, ...JSON.parse((await docs.getItem(LIST)) ?? '{}') }
      } catch {
        // Zostaje sam komputer.
      }
      if (!scanned) return
      // Expo Go podaje ten sam link przy każdym otwarciu, więc tylko nowy kod wraca do komputera.
      const isNew = scanned !== (await codeOf(HERE))
      await setCode(HERE, scanned)
      if (isNew && saved.current !== HERE) await save({ ...saved, current: HERE })
    },
    check: entrance.check,
    /** Zapisuje i wybiera serwer dopiero wtedy, gdy kod pasuje. */
    async connect(url: string, code: string) {
      const origin = await entrance.enter(url, code)
      const known = all().find((server) => server.url === origin)
      const server = known ?? { id: newId(), name: new URL(origin).host, url: origin }
      await setCode(server.id, code)
      await save({ current: server.id, list: known ? saved.list : [...saved.list, server] })
    },
    pick: (id: string) => save({ ...saved, current: id }),
    /** Znika z listy razem z kodem i kopią rozmów. Rozmowy zostają na serwerze. */
    async remove(id: string) {
      if (id === HERE || id === current().id) throw new Error('To jest otwarty serwer. Najpierw wybierz inny.')
      await save({ ...saved, list: saved.list.filter((server) => server.id !== id) })
      codes.delete(id)
      await Promise.all([secrets.remove(secretOf(id)).catch(() => {}), erase(id).catch(() => {})])
    },
  }
}
