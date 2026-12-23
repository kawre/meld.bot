/**
 * Prośby agentów o zgodę. Czekają, aż ktoś odpowie na dowolnym urządzeniu albo aż praca się skończy.
 * @typedef {'once' | 'all' | false} Answer
 */
export function createAsks({ newId = () => crypto.randomUUID(), onChange = () => {} } = {}) {
  const open = new Map()

  return {
    /** Na ekran trafia sama treść prośby. */
    get list() {
      return [...open.values()].map(({ id, title, detail }) => ({ id, title, detail }))
    },
    set onChange(listener) {
      onChange = listener
    },
    /** Port zgody dla dostawców. @type {import('../providers/consent.js').Ask} */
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
    /** Pierwsza odpowiedź wygrywa; `false` w wyniku znaczy, że ktoś był szybszy. */
    answer(id, answer) {
      const found = open.get(id)
      found?.close(['once', 'all'].includes(answer) ? answer : false)
      return Boolean(found)
    },
  }
}
