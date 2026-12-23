// A queue that merges events from many sources into one reply stream.

/** `close` ends the stream after handing out what is already queued; given an error, it throws it at the end. */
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
