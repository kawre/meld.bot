// One agent reply that the user can add to while it is in progress.

/**
 * A follow-up goes straight to the provider; if it cannot take it, we interrupt the reply
 * once the message being written is whole, and ask again, with what was already said and the follow-up at the end.
 * @param {(messages: object[], signal: AbortSignal) => Promise<import('./ports.js').Reply>} ask
 * @param {object[]} messages
 * @param {AbortSignal} signal
 */
export function createTalk(ask, messages, signal) {
  let history = messages
  let reply = null
  let cut
  let text = ''
  // Follow-ups waiting for the connection or for asking again.
  const waiting = []

  async function connect() {
    cut = new AbortController()
    reply = await ask(history, AbortSignal.any([signal, cut.signal]))
    if (reply.steer) for (const message of waiting.splice(0)) reply.steer(message)
    else if (waiting.length > 0) cut.abort()
  }

  async function* parts() {
    for (;;) {
      const said = []
      text = ''
      const settle = () => {
        if (text) said.push({ role: 'assistant', text, files: [] })
        text = ''
      }
      try {
        if (!reply) await connect()
        for await (const part of reply) {
          if (typeof part === 'string') text += part
          else if (!part.action) {
            settle()
            if (waiting.length > 0) cut.abort()
          }
          yield part
        }
      } catch (error) {
        // An error after our own abort means nothing.
        if (signal.aborted || waiting.length === 0) throw error
      }
      if (signal.aborted || waiting.length === 0) return
      settle()
      const added = waiting.splice(0)
      history = [...history, ...said, ...added.map(({ role, text, files, note }) => ({ role, text, files, ...(note && { note }) }))]
      reply = null
      for (const { id } of added) yield { steered: id }
    }
  }

  return {
    /** A connection error is reported before the reply starts. */
    async open() {
      await connect()
      return this
    },
    steer(message) {
      if (reply?.steer) return reply.steer(message)
      waiting.push(message)
      if (reply && !text) cut.abort()
    },
    [Symbol.asyncIterator]: parts,
  }
}
