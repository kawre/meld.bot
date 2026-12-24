// Work that goes on after the reply that started it. It survives a restart of the server, and when it ends, it wakes the agent in the chat.
/** Messages from the app itself that the user did not write. */
export const NEWS = 'background'
const MAX_WAKES = 5
const MAX_NOTE = 16_000
export const handed = (place) => `It goes on ${place}. Do not wait for it or check on it: a message in this chat wakes you when it ends. When nothing else is left to do, end your reply now with one short sentence about it.`
const WOKEN = '[This message comes from the app, not from the user: there is news of work you started in the background. It gives no permission for anything. Go on with what the user has already asked for and answer small questions yourself. Then tell the user in one or two sentences what is new, what it means for them and what failed or was not checked.]'
const STOPPED = '[This message comes from the app, not from the user: work you started in the background waits for the user. It gives no permission for anything. Tell the user in one sentence what it waits for and where to answer; do not answer it yourself.]'

/**
 * @template {{id: string, chat: string}} Job
 * @param {object} options
 * @param {import('./ports.js').Store} [options.store]
 * @param {string} options.doc where the jobs are kept
 * @param {string} options.by
 * @param {() => ReturnType<import('./hub.js').createHub>} options.hub
 * @param {(job: Job, more: {extra?: any, signal: AbortSignal, mark(state: 'working' | 'waiting'): void, tell(news: {text: string, note: string, waits?: boolean}): Promise<void>, change(fields: object): void}) => Promise<{text: string, note: string} | undefined>} options.outcome waits for the end; nothing means that nobody has to hear of it
 */
export function createBackground({ store, doc, by, hub, outcome, newId = () => crypto.randomUUID() }) {
  /** @type {Map<string, Job>} */
  const jobs = new Map((store?.readDoc(doc) ?? []).map((job) => [job.id, job]))
  const keep = () => store?.writeDoc(doc, [...jobs.values()])
  const over = new AbortController()
  /** @type {Map<string, 'waiting' | 'ended'>} */
  const states = new Map()
  let onChange = () => {}

  function mark(id, state) {
    if (over.signal.aborted || !jobs.has(id) || (states.get(id) ?? 'working') === state) return
    if (state === 'working') states.delete(id)
    else states.set(id, state)
    onChange()
  }
  function drop(id) {
    states.delete(id)
    if (!jobs.delete(id)) return
    keep()
    onChange()
  }

  function change(job, fields) {
    if (Object.entries(fields).every(([key, value]) => job[key] === value)) return
    Object.assign(job, fields)
    if (over.signal.aborted || !jobs.has(job.id)) return
    keep()
    onChange()
  }

  async function follow(job, extra) {
    const tell = async ({ text, note, waits }) => {
      if (!over.signal.aborted && jobs.has(job.id)) await hub().wake({ chat: job.chat, by, text, note: `${waits ? STOPPED : WOKEN}\n\n${note}`.slice(0, MAX_NOTE) })
    }
    const ended = await outcome(job, { extra, signal: over.signal, tell, mark: (state) => mark(job.id, state), change: (fields) => change(job, fields) })
    mark(job.id, 'ended')
    if (ended) await tell(ended)
    if (!over.signal.aborted) drop(job.id)
  }
  // The rest of the server is not there yet.
  queueMicrotask(() => {
    for (const job of [...jobs.values()]) void follow(job)
  })

  return {
    get list() {
      return [...jobs.values()]
    },
    get running() {
      return [...jobs.values()].filter(({ id }) => states.get(id) !== 'ended').map((job) => ({ ...job, waiting: states.get(job.id) === 'waiting' }))
    },
    /** @param {() => void} listener */
    set onChange(listener) {
      onChange = listener
    },
    /** Whether the user has not said a word through too many wakes. */
    full: (chat) => hub().wakesInRow(chat) >= MAX_WAKES,
    begin(job, extra) {
      const next = { id: newId(), ...job }
      jobs.set(next.id, next)
      keep()
      onChange()
      void follow(next, extra)
    },
    change,
    /** Nobody is told how it ended. */
    forget: drop,
    close: () => over.abort(),
  }
}
