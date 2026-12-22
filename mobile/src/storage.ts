import AsyncStorage from '@react-native-async-storage/async-storage'
import { Directory, File, Paths } from 'expo-file-system'
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import type { Attachment, Chat } from '../../src/types'

const PREFIX = 'chat.'
const folderOf = (chatId: string) => new Directory(Paths.document, 'zalaczniki', chatId)

/** Zdjęcia zapisuje w plikach, a w bazie same nazwy: baza na Androidzie nie mieści dużych rekordów. */
function pack(chat: Chat) {
  const keep = (file: Attachment, name: string) => {
    try {
      const folder = folderOf(chat.id)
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
  const messages = chat.messages.map((message) =>
    message.files ? { ...message, files: message.files.map((file, index) => keep(file, `${message.id}-${index}`)) } : message)
  return JSON.stringify({ ...chat, messages })
}

async function unpack(value: string): Promise<Chat> {
  const chat = JSON.parse(value) as Chat
  const messages = await Promise.all(chat.messages.map(async (message) => {
    if (!message.files) return message
    const files = await Promise.all(message.files.map(async (file, index) => {
      if (file.data !== undefined) return [file]
      // Bez pliku zostaje sama wiadomość.
      return new File(folderOf(chat.id), `${message.id}-${index}`).text().then((data) => [{ ...file, data }], () => [])
    }))
    return { ...message, files: files.flat() }
  }))
  return { ...chat, messages }
}

function forget(chatId: string) {
  try {
    const folder = folderOf(chatId)
    if (folder.exists) folder.delete()
  } catch {
    // Zostanie tylko nieużywany plik.
  }
}

/** Każda rozmowa ma własny klucz, więc zapisujemy tylko te, które się zmieniły. */
export async function loadChats(): Promise<Chat[]> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX))
    return await Promise.all((await AsyncStorage.multiGet(keys)).flatMap(([, value]) => (value ? [unpack(value)] : [])))
  } catch {
    return []
  }
}

/** Zapisuje z małym opóźnieniem, a przy chowaniu aplikacji od razu. */
export function usePersisted(chats: Chat[]) {
  const latest = useRef(chats)
  const saved = useRef(chats)
  const flush = useRef(() => {
    const before = new Map(saved.current.map((chat) => [chat.id, chat]))
    const changed = latest.current.filter((chat) => before.get(chat.id) !== chat)
    for (const { id } of latest.current) before.delete(id)
    saved.current = latest.current
    if (changed.length > 0) void AsyncStorage.multiSet(changed.map((chat) => [PREFIX + chat.id, pack(chat)])).catch(() => {})
    if (before.size > 0) {
      const gone = [...before.keys()]
      void AsyncStorage.multiRemove(gone.map((id) => PREFIX + id)).catch(() => {})
      gone.forEach(forget)
    }
  })

  useEffect(() => {
    latest.current = chats
    const timer = setTimeout(flush.current, 400)
    return () => clearTimeout(timer)
  }, [chats])
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => state !== 'active' && flush.current())
    return () => listener.remove()
  }, [])
}
