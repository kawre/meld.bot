export const MODES = ['ask', 'normal', 'full']
export const PATIENCE = 15 * 60_000

export const modeOf = (chat) => (MODES.includes(chat?.access) ? chat.access : 'normal')
export const isWider = (next, before) => MODES.indexOf(next) > MODES.indexOf(before)

export function createGuard({ mode = () => 'normal', contained = false, unattended = false, from = {}, patience = PATIENCE, now = Date.now } = {}) {
  const watchers = new WeakMap()
  let missed = false

  function guardBy(mode) {
    const free = ({ routine = false } = {}) => mode() === 'full' || (routine && mode() === 'normal')

    return {
      free,
      get full() {
        return mode() === 'full'
      },
      get strict() {
        return mode() === 'ask'
      },
      watch: (signal, report) => void watchers.set(signal, report),
      through: (ask) => async ({ routine, ...request }, signal, report = watchers.get(signal)) => {
        if (signal.aborted) return false
        if (!request.enter && free({ routine })) {
          report?.('working')
          return 'once'
        }
        if (missed) {
          report?.('refused')
          return false
        }
        report?.('waiting')
        const answer = await ask({ ...request, ...from, ...(mode() === 'ask' && { once: true }), ...(unattended && { until: now() + patience }) }, signal)
        if (signal.aborted) return false
        missed = answer === null
        report?.(answer ? 'working' : 'refused')
        return answer || false
      },
    }
  }

  return Object.assign(guardBy(contained ? () => 'full' : mode), { outside: guardBy(contained ? () => 'normal' : mode) })
}
