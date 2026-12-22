// Kolejka łącząca zdarzenia z wielu źródeł w jeden strumień odpowiedzi.

/** `close` kończy strumień po oddaniu tego, co już czeka; z błędem zgłasza go na końcu. */
export function createChannel() {
  const queue = []
  let wake = () => {}
  let end = null
  return {
    push(value) {
      queue.push(value)
      wake()
    },
    close(error) {
      end ??= { error }
      wake()
    },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (queue.length > 0) yield queue.shift()
        if (end?.error) throw end.error
        if (end) return
        await new Promise((resolve) => (wake = resolve))
      }
    },
  }
}
