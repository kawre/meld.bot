import { useCallback, useSyncExternalStore } from 'react'
import { t } from '../i18n/index.ts'
import type { Attachment } from '../types.ts'
import { ApiError } from './api.ts'
import { isRemovedImage } from './pictures.ts'

export type ImageState =
  | { status: 'ready'; src: string }
  | { status: 'removed' }
  | { status: 'loading' }
  | { status: 'error'; error: string }

type Loaded = { src: string; size: number; free?(): void }
type Entry = { state: ImageState; size: number; free?(): void; listeners: Set<() => void> }

const LOADING: ImageState = { status: 'loading' }
const REMOVED: ImageState = { status: 'removed' }

export function createImageStore({ load, limit }: { load(id: string): Promise<Loaded>; limit: number }) {
  const entries = new Map<string, Entry>()
  let total = 0

  function trim() {
    for (const [id, entry] of entries) {
      if (total <= limit) return
      if (entry.size === 0 || entry.listeners.size > 0) continue
      entries.delete(id)
      total -= entry.size
      entry.free?.()
    }
  }
  function show(entry: Entry, state: ImageState) {
    entry.state = state
    for (const listener of [...entry.listeners]) listener()
  }
  function start(id: string, entry: Entry) {
    show(entry, LOADING)
    load(id).then(({ src, size, free }) => {
      Object.assign(entry, { size, free })
      total += size
      show(entry, { status: 'ready', src })
      trim()
    }, (error: unknown) => {
      if (error instanceof ApiError && error.code === 'not-found') return show(entry, REMOVED)
      if (entry.listeners.size === 0) entries.delete(id)
      show(entry, { status: 'error', error: error instanceof Error ? error.message : t('Could not load the image.') })
    })
  }

  return {
    read: (id: string): ImageState => entries.get(id)?.state ?? LOADING,
    watch(id: string, listener: () => void) {
      const known = entries.get(id)
      const entry = known ?? { state: LOADING, size: 0, listeners: new Set() }
      entries.delete(id)
      entries.set(id, entry)
      entry.listeners.add(listener)
      if (!known || known.state.status === 'error') start(id, entry)
      return () => {
        entry.listeners.delete(listener)
        if (entry.listeners.size > 0) return
        if (entry.state.status === 'error') entries.delete(id)
        trim()
      }
    },
    retry() {
      for (const [id, entry] of [...entries]) if (entry.state.status === 'error') start(id, entry)
    },
    get size() {
      return total
    },
  }
}

const nothing = () => () => {}

export function usePicture(file: Attachment, store: ReturnType<typeof createImageStore>) {
  const id = isRemovedImage(file) || file.data ? undefined : file.image
  const watch = useCallback((listener: () => void) => (id ? store.watch(id, listener) : nothing()), [id, store])
  const stored = useSyncExternalStore(watch, () => (id ? store.read(id) : LOADING))
  const state: ImageState = isRemovedImage(file) ? REMOVED : file.data ? { status: 'ready', src: file.data } : stored
  return { state, retry: store.retry }
}
