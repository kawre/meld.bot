import type { Chat, Message, Turn } from '../types.ts'
import { ApiError, steerReply, streamReply } from './api.ts'
import { createTimeline } from './timeline.ts'

type Options = {
  chat: string
  agent: Chat['agent']
  /** Rozmowa razem z pytaniem, na które agent odpowiada. */
  history: Message[]
  think: boolean
  newId(): string
  onChange(turn: Turn): void
}

type Outcome = {
  messages: Message[]
  /** Na końcu są dopiski, których agent nie zdążył uwzględnić: trzeba zapytać ponownie. */
  again: boolean
  /** Brakuje klucza, konta albo hasła. */
  refused: boolean
}

export type Run = ReturnType<typeof startRun>

/** Jedna odpowiedź od pytania do końca, bez Reacta. `done` oddaje null, gdy ktoś ją zatrzymał. */
export function startRun({ chat, agent, history, think, newId, onChange }: Options) {
  const controller = new AbortController()
  const { signal } = controller
  const timeline = createTimeline(newId)
  const prompt = history.at(-1)!
  const earlier = history.slice(0, -1)
  let accepted = false
  let lastPaint = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined

  function publish() {
    clearTimeout(timer)
    timer = undefined
    lastPaint = performance.now()
    onChange({ accepted, tail: timeline.tail })
  }

  // Nieudane dopisanie nie jest błędem: bez potwierdzenia wiadomość stanie się następnym pytaniem.
  const deliver = (message: Message) => void steerReply(chat, message).catch(() => {})

  function complete(error?: ApiError): Outcome {
    const sent: Message = { ...prompt, delivery: accepted ? 'received' : 'failed' }
    const { messages, missed } = timeline.finish(error?.message)
    const refused = ['setup', 'missing', 'password'].includes(error?.code ?? '')
    if (!error) {
      const late = missed.map((message): Message => ({ ...message, delivery: 'received' }))
      return { messages: [...earlier, sent, ...messages, ...late], again: late.length > 0, refused }
    }
    // Po błędzie nie pytamy dalej sami; „Ponów” wyśle wszystko, łącznie z dopiskami.
    const late = missed.map((message): Message => ({ ...message, delivery: 'failed' }))
    return { messages: [...earlier, sent, ...messages.slice(0, -1), ...late, messages.at(-1)!], again: false, refused }
  }

  async function follow(): Promise<Outcome | null> {
    try {
      const stream = streamReply(chat, agent, history, think, signal, () => {
        accepted = true
        publish()
        timeline.tail.forEach(deliver)
      })
      for await (const part of stream) {
        if (signal.aborted) return null
        timeline.apply(part)
        // Łącz drobne fragmenty przed kosztownym renderowaniem Markdowna.
        if (!timer) {
          const wait = lastPaint + 64 - performance.now()
          if (wait <= 0) publish()
          else timer = setTimeout(publish, wait)
        }
      }
      if (signal.aborted) return null
      return complete(timeline.answered ? undefined : new ApiError('Model nie zwrócił odpowiedzi. Ponów.', 'model'))
    } catch (error) {
      if (signal.aborted) return null
      return complete(error instanceof ApiError ? error : new ApiError('Coś poszło nie tak. Ponów odpowiedź.', 'model'))
    } finally {
      clearTimeout(timer)
    }
  }

  publish()
  return {
    done: follow(),
    /** Dopisuje wiadomość do trwającej odpowiedzi. */
    steer(message: Message) {
      timeline.add(message)
      publish()
      if (accepted) deliver(message)
    },
    /** Przerywa i oddaje rozmowę z tym, co już przyszło. */
    stop(): Message[] {
      clearTimeout(timer)
      controller.abort()
      const said = timeline.tail.some(({ role }) => role === 'assistant')
      const { messages, missed } = timeline.finish(said ? 'Odpowiedź zatrzymana.' : undefined)
      const late = missed.map((message): Message => ({ ...message, delivery: 'cancelled' }))
      return [...earlier, { ...prompt, delivery: accepted ? 'received' : 'cancelled' }, ...messages, ...late]
    },
  }
}
