import type { Chat } from '../types'

// Rozmowy trzymamy w IndexedDB, bo obrazy nie zmieściłyby się w localStorage.
const LEGACY = 'meldbot.chats'
let db: IDBDatabase | null = null
let saved: Chat[] = []

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

export async function loadChats(): Promise<Chat[]> {
  try {
    const request = indexedDB.open('meldbot', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('chats', { keyPath: 'id' })
    db = await done(request)
    saved = await done(db.transaction('chats').objectStore('chats').getAll())
  } catch {
    // Zablokowany zapis: aplikacja działa dalej, tylko bez pamięci.
  }
  return migrate(saved)
}

/** Przenosi rozmowy z wersji 0.1, w której załączniki były samymi nazwami. */
function migrate(chats: Chat[]) {
  try {
    const old = JSON.parse(localStorage.getItem(LEGACY) ?? '[]') as Chat[]
    if (!db || old.length === 0) return chats
    const moved = old.map((chat) => ({
      ...chat,
      messages: chat.messages.map(({ files, ...message }) => ({
        ...message,
        ...(files && { files: files.map((file) => ({ name: String(file), kind: 'text' as const, data: '' })) }),
      })),
    }))
    const all = [...chats, ...moved.filter(({ id }) => !chats.some((chat) => chat.id === id))]
    saveChats(all, () => localStorage.removeItem(LEGACY))
    return all
  } catch {
    return chats
  }
}

/** Zapisuje tylko różnice, więc dwie otwarte karty nie kasują sobie nawzajem rozmów. */
export function saveChats(chats: Chat[], onSaved?: () => void) {
  if (!db || chats === saved) return
  const before = new Map(saved.map((chat) => [chat.id, chat]))
  const transaction = db.transaction('chats', 'readwrite')
  const store = transaction.objectStore('chats')
  for (const chat of chats) {
    if (before.get(chat.id) !== chat) store.put(chat)
    before.delete(chat.id)
  }
  for (const id of before.keys()) store.delete(id)
  if (onSaved) transaction.oncomplete = onSaved
  saved = chats
}
