import { createActions } from './actions.js'
import { NEWS } from './background.js'
import { forModel as withChoice, isOpen } from './choice.js'
import { estimateDeeds } from './context.js'
import { createEnding } from './ending.js'
import { EDITOR } from './flow.js'
import { LEAD } from './former.js'
import { forModel } from './pictures.js'
import { ChatError } from './ports.js'
import { createTimeline } from './timeline.js'
import { createTrail } from './trail.js'

/** Small pieces are merged, because every change goes to all devices. */
const PACE = 64
/** What an agent says this soon after a status was sent together with it, so the status stays. */
const TOGETHER = 1500

/**
 * One reply from the question to the end. It does not depend on anyone watching.
 * `done` resolves to null when someone stopped it; `again` means there are follow-ups at the end that the agent did not get to.
 * @param {object} options
 * @param {ReturnType<import('./chat.js').createChat>} options.chat
 * @param {string} options.id the chat
 * @param {string} [options.agent]
 * @param {import('../src/types.ts').Message[]} options.history the chat including the question
 * @param {boolean} options.think
 * @param {boolean} [options.main] this is the main chat, which has no title
 * @param {string} [options.goal] what the thread is for
 * @param {(title: string, first?: boolean) => boolean} options.onTitle an agent names the chat; false when it may not. `first` means only a chat without a title of its own
 * @param {(message: string) => void} options.onNext an agent suggests what the user may write next
 * @param {(message: string, agent: string, emoji: string) => void} options.onReaction to a message already saved in the chat
 * @param {(turn: import('../src/types.ts').Turn) => void} options.onChange
 */
export function startRun({ chat, id, agent, history, view = (messages) => ({ messages }), think, main, goal, local, job, access, newId, now, onTitle, onNext, onReaction, onChange }) {
  const { hide = (data) => data } = chat
  const controller = new AbortController()
  const { signal } = controller
  const speaker = agent ?? 'meldbot'
  const timeline = createTimeline({ newId, now })
  const prompt = history.at(-1)
  let earlier = history.slice(0, -1)
  let context
  function reportContext(value) {
    if (Number.isSafeInteger(value.used) && value.used >= 0 && Number.isSafeInteger(value.limit) && value.limit > 0) context = value
  }
  let promptParts
  function reportPrompt(parts) {
    if (parts && typeof parts === 'object') promptParts = parts
  }
  let compacted = 0
  /** @type {import('../src/types.ts').Spent | undefined} */
  let spent
  function reportUsage(part) {
    spent = Object.fromEntries(['calls', 'input', 'saved', 'reused', 'output'].map((name) => [name, (spent?.[name] ?? 0) + (Number.isSafeInteger(part[name]) ? part[name] : 0)]))
  }
  /** @type {import('./actions.js').Action[] | undefined} */
  let actions
  let over = false
  const reportAction = createActions((next) => {
    actions = next
    // A late report must not bring a finished reply back.
    if (accepted && !over && !signal.aborted) refresh()
  }, now)
  const record = createTrail({
    now, hide,
    report(deed) {
      if (over || signal.aborted) return
      timeline.act(deed)
      if (accepted) refresh()
    },
  })
  /** @type {import('../src/types.ts').Turn['feelings']} */
  let feelings
  function reportFeeling(who, kind) {
    if (over || signal.aborted) return
    feelings = { ...feelings, [who]: { kind, at: now() } }
    if (accepted) publish()
  }
  /** @type {import('../src/types.ts').Turn['doing']} */
  let doing
  let since = 0
  function reportStatus(who, text) {
    if (over || signal.aborted || (doing?.[who] ?? '') === text) return
    const { [who]: _, ...others } = doing ?? {}
    doing = text ? { ...others, [who]: text } : others
    since = now()
    if (accepted) refresh()
  }
  const reportTitle = (title) => !over && !signal.aborted && onTitle(hide(title))
  let notify
  const ending = createEnding((kind, text) => {
    if (kind === 'title') onTitle(hide(text), true)
    else if (kind === 'next') onNext(hide(text))
    else if (['yes', 'no'].includes(text.toLowerCase())) notify = text.toLowerCase()
  })
  /** Lets the text held back through before anything that comes after it. */
  function settle() {
    const rest = ending.close()
    if (rest) timeline.apply(rest)
  }
  /** To the latest message the agent has read: a follow-up in this reply, or else the question. */
  function reportReaction(who, emoji) {
    if (over || signal.aborted) return
    if (!timeline.react(who, emoji)) onReaction(prompt.id, who, emoji)
    else if (accepted) refresh()
  }
  function reportChoice(choice) {
    if (over || signal.aborted) return 'The reply has ended.'
    if (prompt.by && ![NEWS, EDITOR].includes(prompt.by) && !(prompt.by === LEAD && agent === LEAD)) return 'The user did not ask for this reply, so they are not here to pick. Decide yourself, or say in your answer what is missing.'
    const all = [...earlier, ...timeline.tail]
    if (all.some((message) => isOpen(message.choice))) return 'A choice already waits for the user. Only one can be open at a time, so end your reply now.'
    if (timeline.tail.some(({ role, delivery }) => role === 'user' && !delivery)) return 'The user has just written something new. Read it first.'
    timeline.choose(choice)
    if (accepted) refresh()
  }
  let accepted = false
  let lastShown = -Infinity
  let timer

  function publish() {
    clearTimeout(timer)
    timer = undefined
    lastShown = performance.now()
    onChange({ accepted, tail: hide(timeline.whole), ...(timeline.writing && { writing: true }), ...(actions && { actions: hide(actions) }), ...(feelings && { feelings }), ...(doing && { doing: hide(doing) }) })
  }
  /** Shows the change right away or together with the next ones. */
  function refresh(wait = lastShown + PACE - performance.now()) {
    if (timer) return
    if (wait <= 0) publish()
    else timer = setTimeout(publish, wait)
  }

  // A failed follow-up is not an error: without a receipt the message becomes the next question.
  function deliver(message) {
    try {
      chat.steer({ chat: id, message: withChoice(message, [...earlier, ...timeline.tail]) })
    } catch {
      // As above.
    }
  }

  function complete(error) {
    over = true
    const sent = { ...prompt, delivery: accepted ? 'received' : 'failed' }
    const refused = ['setup', 'missing'].includes(error?.code)
    const { messages, missed } = hide(timeline.finish(error && { error: error.message, ...(refused && { refused }) }))
    if (error && spent) messages[messages.length - 1] = { ...messages.at(-1), spent }
    if (!error) {
      const last = messages.findLastIndex(({ deeds }) => !deeds)
      if (context && last >= 0) {
        const turnDeeds = messages.flatMap((message) => message.deeds ?? [])
        const parts = promptParts ? { ...promptParts, tools: (promptParts.tools ?? 0) + estimateDeeds(turnDeeds) } : undefined
        messages[last] = { ...messages[last], context: { ...context, ...(parts && { parts }), ...(compacted > 0 && { compacted }) } }
      }
      if (spent && last >= 0) messages[last] = { ...messages[last], spent }
      const late = missed.map((message) => ({ ...message, delivery: 'received' }))
      return { messages: [...earlier, sent, ...messages, ...late], again: late.length > 0, notify }
    }
    // After an error we do not keep asking on our own; "Retry" sends everything, follow-ups included.
    const late = missed.map((message) => ({ ...message, delivery: 'failed' }))
    return { messages: [...earlier, sent, ...messages.slice(0, -1), ...late, messages.at(-1)], again: false }
  }

  async function follow() {
    // A stopped provider has nothing more to deliver, so we do not wait for it.
    const stopped = new Promise((resolve) => signal.addEventListener('abort', () => resolve({ done: true }), { once: true }))
    try {
      const { opening, messages: recent, compacted: omitted = 0 } = view(history)
      compacted = Number.isSafeInteger(omitted) && omitted > 0 ? omitted : 0
      const said = recent.filter(({ text, files }) => text || files?.length).map((message) => withChoice(message, history)).map(({ role, text, files, note }) => ({ role, text, files: forModel(files, role), ...(note && { note }) }))
      const messages = opening ? [{ role: 'assistant', text: opening, files: [] }, ...said] : said
      const reply = await chat.reply({ chat: id, agent, messages, older: Boolean(opening), think, main, goal, local, ...(job && { job }), access, ...(prompt.by && { by: prompt.by }) }, signal, { context: reportContext, prompt: reportPrompt, usage: reportUsage, action: reportAction, record, feeling: reportFeeling, status: reportStatus, ...(!main && { title: reportTitle }), react: reportReaction, choice: reportChoice })
      if (signal.aborted) return null
      accepted = true
      publish()
      timeline.tail.forEach(deliver)
      const parts = reply[Symbol.asyncIterator]()
      for (;;) {
        const { done, value } = await Promise.race([parts.next(), stopped])
        if (signal.aborted) return null
        if (done) break
        const { writing } = timeline
        if (typeof value === 'string') {
          const text = ending.take(value)
          if (text.trim()) notify = undefined
          if (text) timeline.apply(text)
        } else if (value.action) {
          timeline.apply(value)
        } else {
          settle()
          timeline.apply(value)
        }
        // The next thing it says is newer than its status.
        if (typeof value === 'string' && now() - since > TOGETHER) reportStatus(speaker, '')
        if (typeof value !== 'string') refresh()
        // A message that arrives in one piece is shown at once, without announcing that it is being written.
        else if (timeline.writing !== writing) refresh(PACE)
      }
      settle()
      return complete(timeline.answered ? undefined : new ChatError('model', 'The model returned no reply. Try again.'))
    } catch (error) {
      if (signal.aborted) return null
      if (error instanceof ChatError) return complete(error)
      console.error(error)
      return complete(new ChatError('network', 'The connection to the model was interrupted. Retry the reply.'))
    } finally {
      clearTimeout(timer)
    }
  }

  publish()
  return {
    done: follow(),
    /** Adds a message to the reply in progress. */
    steer(message) {
      timeline.add(message)
      publish()
      if (accepted) deliver(message)
    },
    /** Changes messages, also those from before this reply, because the reply ends by saving the whole chat. */
    change(next) {
      earlier = earlier.map(next)
      timeline.change(next)
      publish()
    },
    show(pictures, caption = '', at) {
      const list = Array.isArray(pictures) ? pictures : [pictures]
      timeline.apply({ pictures: list, caption, at })
      publish()
    },
    /** Aborts and returns the chat with what has arrived so far. */
    stop(reason = 'Reply stopped.') {
      clearTimeout(timer)
      controller.abort()
      const said = timeline.tail.some(({ role }) => role === 'assistant')
      const { messages, missed } = hide(timeline.finish(said ? { error: reason } : undefined))
      const late = missed.map((message) => ({ ...message, delivery: 'cancelled' }))
      return [...earlier, { ...prompt, delivery: accepted ? 'received' : 'cancelled' }, ...messages, ...late]
    },
  }
}
