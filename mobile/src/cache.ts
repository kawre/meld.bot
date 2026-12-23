import type { Cache, Storage } from '../../src/lib/mirror.ts'
import type { Attachment, Chat, Message } from '../../src/types.ts'

/** Serwer, z którego przyszła aplikacja. Poza nazwami w pamięci telefonu jest taki sam jak inne. */
export const HERE = 'tu'

const DELAY = 400
/** Układ listy sprzed wspólnego serwera; jest tylko w pamięci pierwszego serwera. */
const LAYOUT = 'meldbot.layout'

/** Mała baza klucz → tekst. */
export type Docs = {
  getAllKeys(): Promise<readonly string[]>
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  multiGet(keys: string[]): Promise<readonly (readonly [string, string | null])[]>
  multiSet(entries: [string, string][]): Promise<void>
  multiRemove(keys: string[]): Promise<void>
}
/** Zdjęcia i załączniki; folder to kolejne części ścieżki. */
export type Files = {
  /** Nie nadpisuje pliku, który już jest. */
  save(folder: string[], name: string, data: string): void
  read(folder: string[], name: string): Promise<string>
  remove(folder: string[]): void
}

export type ServerCache = Storage & {
  /** Zapisuje od razu to, co czeka. */
  flush(): Promise<void>
  /** Usuwa kopię tego jednego serwera. */
  erase(): Promise<void>
}

/**
 * Kopia rozmów jednego serwera: widać je od razu i bez połączenia. Każdy serwer ma własne klucze i własny folder,
 * bo lustro oddaje swojemu serwerowi to, czego on jeszcze nie zna. Pamięć pierwszego zostaje pod nazwami sprzed listy serwerów.
 */
export function createCache(id: string, { docs, files }: { docs: Docs; files: Files }): ServerCache {
  const prefix = id === HERE ? '' : `serwer.${id}.`
  const root = id === HERE ? ['zalaczniki'] : ['serwery', id]
  const CHAT = `${prefix}chat.`
  const META = `${prefix}meta`
  const chatKeys = async () => (await docs.getAllKeys()).filter((key) => key.startsWith(CHAT))

  /** Zdjęcia zapisuje w plikach, a w bazie same nazwy: baza na Androidzie nie mieści dużych rekordów. */
  function pack(chatId: string, messages: Message[]) {
    const keep = (file: Attachment, name: string) => {
      try {
        files.save([...root, chatId], name, file.data)
        return { ...file, data: undefined }
      } catch {
        return file
      }
    }
    return messages.map((message) =>
      message.files ? { ...message, files: message.files.map((file, index) => keep(file, `${message.id}-${index}`)) } : message)
  }

  const unpack = (chatId: string, messages: Message[]) =>
    Promise.all(messages.map(async (message) => {
      if (!message.files) return message
      const found = await Promise.all(message.files.map(async (file, index) => {
        if (file.data !== undefined) return [file]
        // Bez pliku zostaje sama wiadomość.
        return files.read([...root, chatId], `${message.id}-${index}`).then((data) => [{ ...file, data }], () => [])
      }))
      return { ...message, files: found.flat() }
    }))

  function forget(folder: string[]) {
    try {
      files.remove(folder)
    } catch {
      // Zostanie tylko nieużywany plik.
    }
  }

  let saved: Chat[] = []
  let waiting: Cache | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Zapisy idą po kolei: numer ostatniej zmiany nigdy nie wyprzedza rozmów. */
  let writing = Promise.resolve()

  function flush() {
    clearTimeout(timer)
    timer = undefined
    if (!waiting) return writing
    const { chats, unsent, ...meta } = waiting
    waiting = null
    const before = new Map(saved.map((chat) => [chat.id, chat]))
    const changed = chats.filter((chat) => before.get(chat.id) !== chat)
    for (const { id } of chats) before.delete(id)
    saved = chats
    const gone = [...before.keys()]
    const packed = {
      ...meta,
      unsent: unsent.map((item) => ({ ...item, message: pack(item.chat, [item.message])[0] })),
    }
    return (writing = writing.then(async () => {
      if (changed.length > 0) await docs.multiSet(changed.map((chat) => [CHAT + chat.id, JSON.stringify({ ...chat, messages: pack(chat.id, chat.messages) })]))
      if (gone.length > 0) await docs.multiRemove(gone.map((id) => CHAT + id))
      for (const id of gone) forget([...root, id])
      await docs.setItem(META, JSON.stringify(packed))
    }).catch(() => {}))
  }

  return {
    async load() {
      try {
        const chats = await Promise.all((await docs.multiGet(await chatKeys())).flatMap(([, value]) => {
          if (!value) return []
          const chat = JSON.parse(value) as Chat
          return [unpack(chat.id, chat.messages).then((messages) => ({ ...chat, messages }))]
        }))
        saved = chats
        const meta = await docs.getItem(META)
        if (!meta) return { chats, layout: id === HERE ? JSON.parse((await docs.getItem(LAYOUT)) ?? 'null') ?? undefined : undefined }
        const { unsent = [], ...rest } = JSON.parse(meta) as Partial<Cache>
        return {
          ...rest,
          chats,
          unsent: await Promise.all(unsent.map(async (item) => ({ ...item, message: (await unpack(item.chat, [item.message]))[0] }))),
        }
      } catch {
        return {}
      }
    },
    /** Zapisuje z małym opóźnieniem, a przy chowaniu aplikacji i zmianie serwera od razu. */
    save(cache) {
      waiting = cache
      timer ??= setTimeout(flush, DELAY)
    },
    flush,
    async erase() {
      waiting = null
      await flush()
      await docs.multiRemove([...(await chatKeys()), META])
      forget(root)
    },
  }
}
