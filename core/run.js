import { ChatError } from './ports.js'
import { createTimeline } from './timeline.js'

/** Drobne fragmenty łączymy, bo każda zmiana idzie do wszystkich urządzeń. */
const PACE = 64

/**
 * Jedna odpowiedź od pytania do końca. Nie zależy od tego, czy ktoś ją ogląda.
 * `done` oddaje null, gdy ktoś ją zatrzymał; `again` znaczy, że na końcu są dopiski, których agent nie zdążył uwzględnić.
 * @param {object} options
 * @param {ReturnType<import('./chat.js').createChat>} options.chat
 * @param {string} options.id rozmowa
 * @param {string} [options.agent]
 * @param {import('../src/types.ts').Message[]} options.history rozmowa razem z pytaniem
 * @param {boolean} options.think
 * @param {(turn: import('../src/types.ts').Turn) => void} options.onChange
 */
export function startRun({ chat, id, agent, history, think, newId, now, onChange }) {
  const controller = new AbortController()
  const { signal } = controller
  const timeline = createTimeline({ newId, now })
  const prompt = history.at(-1)
  const earlier = history.slice(0, -1)
  let context
  function reportContext(value) {
    if (Number.isSafeInteger(value.used) && value.used >= 0 && Number.isSafeInteger(value.limit) && value.limit > 0) context = value
  }
  let accepted = false
  let lastShown = -Infinity
  let timer

  function publish() {
    clearTimeout(timer)
    timer = undefined
    lastShown = performance.now()
    onChange({ accepted, tail: timeline.tail })
  }

  // Nieudane dopisanie nie jest błędem: bez potwierdzenia wiadomość stanie się następnym pytaniem.
  function deliver(message) {
    try {
      chat.steer({ chat: id, message })
    } catch {
      // jw.
    }
  }

  function complete(error) {
    const sent = { ...prompt, delivery: accepted ? 'received' : 'failed' }
    const refused = ['setup', 'missing'].includes(error?.code)
    const { messages, missed } = timeline.finish(error && { error: error.message, ...(refused && { refused }) })
    if (!error) {
      if (context && messages.length) messages[messages.length - 1] = { ...messages.at(-1), context }
      const late = missed.map((message) => ({ ...message, delivery: 'received' }))
      return { messages: [...earlier, sent, ...messages, ...late], again: late.length > 0 }
    }
    // Po błędzie nie pytamy dalej sami; „Ponów” wyśle wszystko, łącznie z dopiskami.
    const late = missed.map((message) => ({ ...message, delivery: 'failed' }))
    return { messages: [...earlier, sent, ...messages.slice(0, -1), ...late, messages.at(-1)], again: false }
  }

  async function follow() {
    // Zatrzymany dostawca nie musi już nic oddać, więc na niego nie czekamy.
    const stopped = new Promise((resolve) => signal.addEventListener('abort', () => resolve({ done: true }), { once: true }))
    try {
      const messages = history.filter(({ text, files }) => text || files?.length).map(({ role, text, files }) => ({ role, text, files }))
      const reply = await chat.reply({ chat: id, agent, messages, think }, signal, reportContext)
      if (signal.aborted) return null
      accepted = true
      publish()
      timeline.tail.forEach(deliver)
      const parts = reply[Symbol.asyncIterator]()
      for (;;) {
        const { done, value } = await Promise.race([parts.next(), stopped])
        if (signal.aborted) return null
        if (done) break
        timeline.apply(value)
        if (timer) continue
        const wait = lastShown + PACE - performance.now()
        if (wait <= 0) publish()
        else timer = setTimeout(publish, wait)
      }
      return complete(timeline.answered ? undefined : new ChatError('model', 'Model nie zwrócił odpowiedzi. Ponów.'))
    } catch (error) {
      if (signal.aborted) return null
      if (error instanceof ChatError) return complete(error)
      console.error(error)
      return complete(new ChatError('network', 'Połączenie z modelem zostało przerwane. Ponów odpowiedź.'))
    } finally {
      clearTimeout(timer)
    }
  }

  publish()
  return {
    done: follow(),
    /** Dopisuje wiadomość do trwającej odpowiedzi. */
    steer(message) {
      timeline.add(message)
      publish()
      if (accepted) deliver(message)
    },
    /** Przerywa i oddaje rozmowę z tym, co już przyszło. */
    stop(reason = 'Odpowiedź zatrzymana.') {
      clearTimeout(timer)
      controller.abort()
      const said = timeline.tail.some(({ role }) => role === 'assistant')
      const { messages, missed } = timeline.finish(said ? { error: reason } : undefined)
      const late = missed.map((message) => ({ ...message, delivery: 'cancelled' }))
      return [...earlier, { ...prompt, delivery: accepted ? 'received' : 'cancelled' }, ...messages, ...late]
    },
  }
}
