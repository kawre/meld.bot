// Jedna odpowiedź agenta, do której użytkownik może coś dopisać w trakcie.

/**
 * Dopisek trafia prosto do dostawcy, a gdy ten nie umie go przyjąć, przerywamy odpowiedź
 * i pytamy ponownie, z tym, co już padło, i z dopiskiem na końcu.
 * @param {(messages: object[], signal: AbortSignal) => Promise<import('./ports.js').Reply>} ask
 * @param {object[]} messages
 * @param {AbortSignal} signal
 */
export function createTalk(ask, messages, signal) {
  let history = messages
  let reply = null
  let cut
  // Dopiski, które czekają na połączenie albo na ponowne pytanie.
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
      let text = ''
      const settle = () => {
        if (text) said.push({ role: 'assistant', text, files: [] })
        text = ''
      }
      try {
        if (!reply) await connect()
        for await (const part of reply) {
          if (typeof part === 'string') text += part
          else settle()
          yield part
        }
      } catch (error) {
        // Błąd po naszym własnym przerwaniu nic nie znaczy.
        if (signal.aborted || waiting.length === 0) throw error
      }
      if (signal.aborted || waiting.length === 0) return
      settle()
      const added = waiting.splice(0)
      history = [...history, ...said, ...added.map(({ role, text, files }) => ({ role, text, files }))]
      reply = null
      for (const { id } of added) yield { steered: id }
    }
  }

  return {
    /** Błąd połączenia zgłaszamy, zanim zacznie się odpowiedź. */
    async open() {
      await connect()
      return this
    },
    steer(message) {
      if (reply?.steer) return reply.steer(message)
      waiting.push(message)
      if (reply) cut.abort()
    },
    [Symbol.asyncIterator]: parts,
  }
}
