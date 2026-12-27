import type { Chat } from '../types'
import type { Cache, Storage } from './mirror'

// A copy of the chats in IndexedDB, because images would not fit in localStorage. It makes the history work offline.
const LAYOUT = 'meldbot.layout'
const DELAY = 400
type Meta = Omit<Cache, 'chats'>
let db: IDBDatabase | null = null
let saved: Chat[] = []
let unconfirmed = new Set<string>()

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
    // Storage is blocked: the app keeps working, just without memory.
    return {}
  }
}

/** The panel layout from before the shared server. */
function oldLayout() {
  try {
    return JSON.parse(localStorage.getItem(LAYOUT) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

/** Saves only the differences, together with the number of the last change, so nothing is missing after a start. */
function write({ chats, ...meta }: Cache) {
  if (!db) return
  const before = new Map<string, Chat | undefined>(saved.map((chat) => [chat.id, chat]))
  for (const id of unconfirmed) before.set(id, undefined)
  const transaction = db.transaction(['chats', 'meta'], 'readwrite')
  const store = transaction.objectStore('chats')
  const changed = new Set<string>()
  for (const chat of chats) {
    if (before.get(chat.id) !== chat) {
      store.put(chat)
      changed.add(chat.id)
    }
    before.delete(chat.id)
  }
  for (const id of before.keys()) {
    store.delete(id)
    changed.add(id)
  }
  transaction.objectStore('meta').put(meta, 'meta')
  saved = chats
  unconfirmed = changed
  transaction.oncomplete = () => {
    if (unconfirmed === changed) unconfirmed.clear()
  }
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
  /** Saves with a small delay, but right away when the app is closed or hidden. */
  save(cache) {
    waiting = cache
    timer ??= setTimeout(flush, DELAY)
  },
}
