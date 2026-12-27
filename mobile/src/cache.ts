import type { Cache, Storage } from '../../src/lib/mirror.ts'
import type { Attachment, Chat, Message } from '../../src/types.ts'

/**
 * The server the app came from. Apart from its names in the phone's storage, it is like any other.
 * Names in storage stay Polish here and below: under new ones, phones would lose what they have saved.
 */
export const HERE = 'tu'

const DELAY = 400
/** The list layout from before the shared server; it exists only in the first server's storage. */
const LAYOUT = 'meldbot.layout'

/** A small key → text database. */
export type Docs = {
  getAllKeys(): Promise<readonly string[]>
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  multiGet(keys: string[]): Promise<readonly (readonly [string, string | null])[]>
  multiSet(entries: [string, string][]): Promise<void>
  multiRemove(keys: string[]): Promise<void>
}
/** Photos and attachments; a folder is a list of path segments. */
export type Files = {
  /** Does not overwrite a file that already exists. */
  save(folder: string[], name: string, data: string): void
  read(folder: string[], name: string): Promise<string>
  remove(folder: string[]): void
}

export type ServerCache = Storage & {
  /** Saves whatever is pending right away. */
  flush(): Promise<void>
  /** Deletes the copy of this one server. */
  erase(): Promise<void>
}

/**
 * A copy of one server's chats: visible right away and offline. Each server has its own keys and its own folder,
 * because the mirror gives its server whatever that server does not know yet. The first one's storage keeps its names from before the server list.
 */
export function createCache(id: string, { docs, files }: { docs: Docs; files: Files }): ServerCache {
  const prefix = id === HERE ? '' : `serwer.${id}.`
  const root = id === HERE ? ['zalaczniki'] : ['serwery', id]
  const CHAT = `${prefix}chat.`
  const META = `${prefix}meta`
  const chatKeys = async () => (await docs.getAllKeys()).filter((key) => key.startsWith(CHAT))

  /** Photos are saved in files and only their names in the database: on Android it cannot hold large records. */
  function pack(chatId: string, messages: Message[]) {
    const keep = (file: Attachment, name: string) => {
      // A picture that has not been loaded yet. A saved file is never overwritten, so an empty one would stay for good.
      if (!file.data) return file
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
        // Without the file, just the message remains.
        return files.read([...root, chatId], `${message.id}-${index}`).then((data) => [{ ...file, data }], () => [])
      }))
      return { ...message, files: found.flat() }
    }))

  function forget(folder: string[]) {
    try {
      files.remove(folder)
    } catch {
      // Only an unused file will be left behind.
    }
  }

  let saved: Chat[] = []
  let waiting: Cache | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Writes go one after another: the number of the last change never gets ahead of the chats. */
  let writing = Promise.resolve()

  function flush() {
    clearTimeout(timer)
    timer = undefined
    if (!waiting) return writing
    const { chats, unsent, ...meta } = waiting
    waiting = null
    return (writing = writing.then(async () => {
      const before = new Map(saved.map((chat) => [chat.id, chat]))
      const changed = chats.filter((chat) => before.get(chat.id) !== chat)
      for (const { id } of chats) before.delete(id)
      const gone = [...before.keys()]
      const packed = {
        ...meta,
        unsent: unsent.map((item) => ({ ...item, message: pack(item.chat, [item.message])[0] })),
      }
      if (changed.length > 0) await docs.multiSet(changed.map((chat) => [CHAT + chat.id, JSON.stringify({ ...chat, messages: pack(chat.id, chat.messages) })]))
      if (gone.length > 0) await docs.multiRemove(gone.map((id) => CHAT + id))
      saved = chats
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
    /** Saves with a small delay, but right away when the app is hidden or the server is switched. */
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
