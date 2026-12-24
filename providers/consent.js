import { createGuard } from '../core/guard.js'

/**
 * A request for permission for an agent's action. `once` allows this one, `all` every one until the reply ends.
 * @typedef {(tool: {title: string, detail: string}, signal: AbortSignal) => Promise<'once' | 'all' | false>} Ask
 */

/**
 * One agent's permissions within one reply. The next reply creates new ones, so it asks again.
 * Requests go one after another, so that `all` also covers those already waiting.
 * @param {Ask} ask
 * @param {import('../core/guard.js').Guard} [guard] the mode of the chat; `routine` tools need a yes only when everything does
 * @returns {(tool: {title: string, detail: string, routine?: boolean}, signal: AbortSignal, report?: import('../core/guard.js').Report) => Promise<boolean>}
 */
export function createConsent(ask, guard = createGuard()) {
  const permit = guard.through(ask)
  let all = false
  let last = Promise.resolve()

  async function decide(tool, signal, report) {
    if (signal.aborted) return false
    if (all && !guard.strict) {
      report?.('working')
      return true
    }
    const answer = await permit(tool, signal, report)
    if (signal.aborted) return false
    all = answer === 'all'
    return all || answer === 'once'
  }

  return (tool, signal, report) => {
    if (guard.free(tool)) return Promise.resolve(!signal.aborted)
    report?.('waiting')
    const answer = last.then(() => decide(tool, signal, report))
    last = answer.catch(() => {})
    return answer
  }
}
