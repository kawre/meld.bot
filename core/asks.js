/**
 * Agents' permission requests. They wait until someone answers on any device or the work ends.
 * @typedef {'once' | 'all' | false} Answer
 */
export function createAsks({ newId = () => crypto.randomUUID(), onChange = () => {} } = {}) {
  const open = new Map()

  return {
    /** Only the request itself reaches the screen. */
    get list() {
      return [...open.values()].map(({ id, title, detail }) => ({ id, title, detail }))
    },
    set onChange(listener) {
      onChange = listener
    },
    /** The permission port for providers. @type {import('../providers/consent.js').Ask} */
    ask({ title, detail }, signal) {
      if (signal.aborted) return Promise.resolve(false)
      const id = newId()
      return new Promise((resolve) => {
        const close = (answer) => {
          if (!open.delete(id)) return
          signal.removeEventListener('abort', cancel)
          resolve(answer)
          onChange()
        }
        const cancel = () => close(false)
        signal.addEventListener('abort', cancel, { once: true })
        open.set(id, { id, title, detail, close })
        onChange()
      })
    },
    /** The first answer wins; `false` as the result means someone was faster. */
    answer(id, answer) {
      const found = open.get(id)
      found?.close(['once', 'all'].includes(answer) ? answer : false)
      return Boolean(found)
    },
  }
}
