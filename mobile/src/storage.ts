import AsyncStorage from '@react-native-async-storage/async-storage'
import { Directory, File, Paths } from 'expo-file-system'
import { AppState } from 'react-native'
import type { Cache, Storage } from '../../src/lib/mirror'
import type { Attachment, Chat, Message } from '../../src/types'

const PREFIX = 'chat.'
const META = 'meta'
/** Układ listy sprzed wspólnego serwera. */
const LAYOUT = 'meldbot.layout'
const DELAY = 400
const folderOf = (chatId: string) => new Directory(Paths.document, 'zalaczniki', chatId)

/** Zdjęcia zapisuje w plikach, a w bazie same nazwy: baza na Androidzie nie mieści dużych rekordów. */
function pack(chatId: string, messages: Message[]) {
  const keep = (file: Attachment, name: string) => {
    try {
      const folder = folderOf(chatId)
      const target = new File(folder, name)
      if (!target.exists) {
        folder.create({ intermediates: true, idempotent: true })
        target.writeSync(file.data)
      }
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
    const files = await Promise.all(message.files.map(async (file, index) => {
      if (file.data !== undefined) return [file]
      // Bez pliku zostaje sama wiadomość.
      return new File(folderOf(chatId), `${message.id}-${index}`).text().then((data) => [{ ...file, data }], () => [])
    }))
    return { ...message, files: files.flat() }
  }))

function forget(chatId: string) {
  try {
    const folder = folderOf(chatId)
    if (folder.exists) folder.delete()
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
  if (!waiting) return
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
  writing = writing.then(async () => {
    if (changed.length > 0) await AsyncStorage.multiSet(changed.map((chat) => [PREFIX + chat.id, JSON.stringify({ ...chat, messages: pack(chat.id, chat.messages) })]))
    if (gone.length > 0) await AsyncStorage.multiRemove(gone.map((id) => PREFIX + id))
    gone.forEach(forget)
    await AsyncStorage.setItem(META, JSON.stringify(packed))
  }).catch(() => {})
}
AppState.addEventListener('change', (state) => state !== 'active' && flush())

/** Kopia rozmów na telefonie: widać je od razu i bez połączenia. Każda ma własny klucz, więc zapisujemy tylko zmienione. */
export const storage: Storage = {
  async load() {
    try {
      const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX))
      const chats = await Promise.all((await AsyncStorage.multiGet(keys)).flatMap(([, value]) => {
        if (!value) return []
        const chat = JSON.parse(value) as Chat
        return [unpack(chat.id, chat.messages).then((messages) => ({ ...chat, messages }))]
      }))
      saved = chats
      const meta = await AsyncStorage.getItem(META)
      if (!meta) return { chats, layout: JSON.parse((await AsyncStorage.getItem(LAYOUT)) ?? 'null') ?? undefined }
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
  /** Zapisuje z małym opóźnieniem, a przy chowaniu aplikacji od razu. */
  save(cache) {
    waiting = cache
    timer ??= setTimeout(flush, DELAY)
  },
}
