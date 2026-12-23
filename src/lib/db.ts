import type { Chat } from '../types'
import type { Cache, Storage } from './mirror'

// Kopia rozmów w IndexedDB, bo obrazy nie zmieściłyby się w localStorage. Dzięki niej historia działa bez połączenia.
const LAYOUT = 'meldbot.layout'
const DELAY = 400
type Meta = Omit<Cache, 'chats'>
let db: IDBDatabase | null = null
let saved: Chat[] = []

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

async function load(): Promise<Partial<Cache>> {
  try {
    const request = indexedDB.open('meldbot', 2)
    request.onupgradeneeded = () => {
      for (const name of ['chats', 'meta']) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, name === 'chats' ? { keyPath: 'id' } : undefined)
      }
    }
    db = await done(request)
    const read = db.transaction(['chats', 'meta'])
    const [chats, meta] = await Promise.all([done<Chat[]>(read.objectStore('chats').getAll()), done<Meta | undefined>(read.objectStore('meta').get('meta'))])
    saved = chats
    return { chats, ...(meta ?? { layout: oldLayout() }) }
  } catch {
    // Zablokowany zapis: aplikacja działa dalej, tylko bez pamięci.
    return {}
  }
}

/** Układ panelu sprzed wspólnego serwera. */
function oldLayout() {
  try {
    return JSON.parse(localStorage.getItem(LAYOUT) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

/** Zapisuje tylko różnice, razem z numerem ostatniej zmiany, żeby po starcie niczego nie brakowało. */
function write({ chats, ...meta }: Cache) {
  if (!db) return
  const before = new Map(saved.map((chat) => [chat.id, chat]))
  const transaction = db.transaction(['chats', 'meta'], 'readwrite')
  const store = transaction.objectStore('chats')
  for (const chat of chats) {
    if (before.get(chat.id) !== chat) store.put(chat)
    before.delete(chat.id)
  }
  for (const id of before.keys()) store.delete(id)
  transaction.objectStore('meta').put(meta, 'meta')
  saved = chats
}

let waiting: Cache | null = null
let timer: ReturnType<typeof setTimeout> | undefined
function flush() {
  clearTimeout(timer)
  timer = undefined
  if (waiting) write(waiting)
  waiting = null
}
document.addEventListener('visibilitychange', flush)
addEventListener('pagehide', flush)

export const storage: Storage = {
  load,
  /** Zapis z małym opóźnieniem, a przy zamykaniu lub chowaniu aplikacji od razu. */
  save(cache) {
    waiting = cache
    timer ??= setTimeout(flush, DELAY)
  },
}
