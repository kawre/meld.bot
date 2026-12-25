/**
 * Agents' permission requests. They wait until someone answers on any device or the work ends.
 * @typedef {'once' | 'all' | false} Answer
 * `once` is a request that has to be answered by itself. `changes` says what will be different, for a clearer screen than `detail`.
 * @typedef {{title: string, detail: string, once?: boolean, changes?: import('../src/types.ts').Change[], note?: string, until?: number, chat?: string, run?: string}} Request
 * With `until` it closes by itself at that time, with null as the answer.
 */
export function createAsks({ newId = () => crypto.randomUUID(), onChange = () => {} } = {}) {
  const open = new Map()

  return {
    /** Only the request itself reaches the screen. */
    get list() {
      return [...open.values()].map(({ close: _, ...request }) => request)
    },
    set onChange(listener) {
      onChange = listener
    },
    /** The permission port for providers. @type {(request: Request, signal: AbortSignal) => Promise<Answer | null>} */
    ask({ title, detail, once, changes, note, until, chat, run }, signal) {
      if (signal.aborted) return Promise.resolve(false)
      const id = newId()
      return new Promise((resolve) => {
        const close = (answer) => {
          if (!open.delete(id)) return
          clearTimeout(timer)
          signal.removeEventListener('abort', cancel)
          resolve(answer)
          onChange()
        }
        const cancel = () => close(false)
        const timer = until && setTimeout(() => close(null), until - Date.now())
        if (timer) timer.unref?.()
        signal.addEventListener('abort', cancel, { once: true })
        open.set(id, { id, title, detail, ...(once && { once }), ...(changes && { changes }), ...(note && { note }), ...(until && { until }), ...(chat && { chat }), ...(run && { run }), close })
        onChange()
      })
    },
    /** The first answer wins; `false` as the result means someone was faster. */
    answer(id, answer) {
      const found = open.get(id)
      // An older app may still offer more than the request allows.
      found?.close(['once', 'all'].includes(answer) ? (found.once ? 'once' : answer) : false)
      return Boolean(found)
    },
  }
}
