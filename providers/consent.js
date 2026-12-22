/**
 * Pytanie o zgodę na działanie agenta. `once` to zgoda na to jedno, `all` na wszystkie do końca odpowiedzi.
 * @typedef {(tool: {title: string, detail: string}, signal: AbortSignal) => Promise<'once' | 'all' | false>} Ask
 */

/**
 * Zgody jednego agenta w jednej odpowiedzi. Następna odpowiedź tworzy nowe, więc znowu pyta.
 * Pytania idą po kolei, żeby `all` objęło też te, które już czekają.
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
