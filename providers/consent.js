/**
 * A request for permission for an agent's action. `once` allows this one, `all` every one until the reply ends.
 * @typedef {(tool: {title: string, detail: string}, signal: AbortSignal) => Promise<'once' | 'all' | false>} Ask
 */

/**
 * One agent's permissions within one reply. The next reply creates new ones, so it asks again.
 * Requests go one after another, so that `all` also covers those already waiting.
 * @param {Ask} ask
 * @returns {(tool: {title: string, detail: string}, signal: AbortSignal) => Promise<boolean>}
 */
export function createConsent(ask) {
  let all = false
  let last = Promise.resolve()

  async function decide(tool, signal) {
    if (signal.aborted) return false
    if (all) return true
    const answer = await ask(tool, signal)
    if (signal.aborted) return false
    all = answer === 'all'
    return all || answer === 'once'
  }

  return (tool, signal) => {
    const answer = last.then(() => decide(tool, signal))
    last = answer.catch(() => {})
    return answer
  }
}
