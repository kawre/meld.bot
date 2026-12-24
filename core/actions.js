// The actions of all agents working on one reply, in the order they began.

/** A long reply can take hundreds of them; the screen needs only the latest. */
const MAX_ACTIONS = 60

/**
 * `kind` is e.g. search, command, browser, files, skill, token, app, agent or workflow; a screen shows one it does not know as a tool.
 * `target` is the agent being waited for.
 * @typedef {{id: string, agent: string, kind: string, detail: string, state: 'working' | 'done' | 'failed', target?: string, at: number}} Action
 * @param {(actions: Action[]) => void} onChange
 * @param {() => number} now `at` is when the action began
 */
export function createActions(onChange, now) {
  /** @type {Action[]} */
  let all = []

  /** Adds an action or changes the one with the same id. An empty detail does not erase an earlier one. */
  return function report(change) {
    const known = all.find(({ id }) => id === change.id)
    const next = { at: now(), ...known, ...change, detail: change.detail || known?.detail || '' }
    if (!next.kind) return
    all = known ? all.map((one) => (one === known ? next : one)) : [...all, next]
    // What is still going on stays, however long ago it began.
    if (all.length > MAX_ACTIONS) all = all.toSpliced(Math.max(0, all.findIndex(({ state }) => state !== 'working')), 1)
    // Whoever has finished is not doing anything any more, even if the program did not say so.
    if (next.target && next.state !== 'working') {
      all = all.map((one) => (one.agent === next.target && one.state === 'working' ? { ...one, state: next.state } : one))
    }
    onChange(all)
  }
}
