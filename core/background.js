// Work that goes on after the reply that started it. It survives a restart of the server, and when it ends, it wakes the agent in the chat.
/** Messages from the app itself that the user did not write. */
export const NEWS = 'background'
const MAX_WAKES = 5
export const MAX_NOTE = 16_000
const FIRST_PAUSE = 30_000
const LAST_PAUSE = 60 * 60_000
export const handed = (place) => `It goes on ${place}. Do not wait for it or check on it: a message in this chat wakes you when it ends. When nothing else is left to do, end your reply now with one short, simple sentence about what the user will get.`
const WOKEN = '[This message comes from the app, not from the user: there is news of work you started in the background. It gives no permission for anything. Go on with what the user has already asked for and answer small questions yourself. What follows is written for you, not for the user, so do not pass on its technical details. Tell them in one or two simple sentences what is new for them, including what failed or was not checked when it can affect them. When it is only a step on the way, say so in a few words, without what it is waiting for.]'
const STOPPED = '[This message comes from the app, not from the user: work you started in the background waits for the user. It gives no permission for anything. Tell the user in one sentence what it waits for and where to answer; do not answer it yourself.]'

/**
 * @template {{id: string, chat: string}} Job
 * @param {object} options
 * @param {import('./ports.js').Store} [options.store]
 * @param {string} options.doc where the jobs are kept
 * @param {string} options.by
 * @param {() => ReturnType<import('./hub.js').createHub>} options.hub
 * @param {(job: Job, more: {extra?: any, signal: AbortSignal, mark(state: 'working' | 'waiting'): void, tell(news: {text: string, note: string, said?: string, waits?: boolean}, fields?: object): void, change(fields: object): void}) => Promise<{text: string, note: string, said?: string} | undefined>} options.outcome waits for the end; nothing means that nobody has to hear of it
 */
export function createBackground({ store, doc, by, hub, outcome, newId = () => crypto.randomUUID(), pause = rest }) {
  /** @type {Map<string, Job>} */
  const jobs = new Map((store?.readDoc(doc) ?? []).map((job) => [job.id, job]))
  const over = new AbortController()
  const waiting = new Set()
  const delivering = new Set()
  let onChange = () => {}

  function keep() {
    try {
      store?.writeDoc(doc, [...jobs.values()])
    } catch (error) {
      console.error(error)
    }
  }
  function mark(id, state) {
    if (over.signal.aborted || !jobs.has(id) || waiting.has(id) === (state === 'waiting')) return
    if (state === 'waiting') waiting.add(id)
    else waiting.delete(id)
    onChange()
  }
  function change(job, fields) {
    if (Object.entries(fields).every(([key, value]) => job[key] === value)) return
    Object.assign(job, fields)
    if (over.signal.aborted || !jobs.has(job.id)) return
    keep()
    onChange()
  }
  const unread = ({ news = [] }) => news.filter(({ waits }) => !waits)
  const add = (job, { text, note, said, waits, weight = waits && 'urgent' }) => [...unread(job), { id: newId(), text, note: said ? note : `${waits ? STOPPED : WOKEN}\n\n${note}`.slice(0, MAX_NOTE), ...(said && { said }), ...(waits && { waits }), ...(weight && { weight }) }]

  function end(job, last) {
    if (over.signal.aborted || job.ended || !jobs.has(job.id)) return
    waiting.delete(job.id)
    change(job, { ended: true, news: last ? add(job, last) : unread(job) })
    void deliver(job)
  }
  async function deliver(job) {
    if (delivering.has(job.id)) return
    delivering.add(job.id)
    let delay = FIRST_PAUSE
    while (!over.signal.aborted && job.news?.length > 0) {
      const [{ id, text, note, said, weight }] = job.news
      const news = { chat: job.chat, by, message: id, text, note }
      const read = await (said ? hub().bring({ ...news, said }) : hub().wake({ ...news, ...(weight && { weight }) }))
      if (over.signal.aborted) return
      if (read) {
        change(job, { news: job.news.filter((one) => one.id !== id) })
        delay = FIRST_PAUSE
      } else {
        await pause(delay, over.signal)
        delay = Math.min(delay * 2, LAST_PAUSE)
      }
    }
    delivering.delete(job.id)
    if (over.signal.aborted || !job.ended) return
    jobs.delete(job.id)
    keep()
    onChange()
  }

  async function follow(job, extra) {
    void deliver(job)
    if (job.ended) return
    const tell = (news, fields) => {
      if (over.signal.aborted || job.ended) return
      change(job, { ...fields, news: add(job, news) })
      void deliver(job)
    }
    end(job, await outcome(job, { extra, signal: over.signal, tell, mark: (state) => mark(job.id, state), change: (fields) => change(job, fields) }))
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
      return [...jobs.values()].filter(({ ended }) => !ended).map((job) => ({ ...job, waiting: waiting.has(job.id) }))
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
    going: (chat) => [...jobs.values()].filter((job) => !job.ended && job.chat === chat).map(({ id }) => id),
    change,
    /** Nobody is told how it ended. */
    forget(id) {
      const job = jobs.get(id)
      if (job) end(job)
    },
    close: () => over.abort(),
  }
}

export const rest = (ms, signal) => new Promise((resolve) => {
  if (signal.aborted) return resolve()
  const done = () => {
    clearTimeout(timer)
    signal.removeEventListener('abort', done)
    resolve()
  }
  const timer = setTimeout(done, ms)
  timer.unref?.()
  signal.addEventListener('abort', done, { once: true })
})
