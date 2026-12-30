type Target = { on: boolean; token?: string; pending: boolean }
export type PushState = { on: boolean; all?: boolean; targets: Record<string, Target> }

export function createPushSync(initial: PushState, persist: (state: PushState) => void, delivery: {
  token(): Promise<string>
  save(id: string, token: string, all: boolean): Promise<void>
  remove(id: string, token: string): Promise<void>
}) {
  let state = initial
  const listeners = new Set<() => void>()
  const tails = new Map<string, Promise<void>>()

  function write(next: PushState) {
    persist(next)
    state = next
    listeners.forEach(listener => listener())
  }

  function run(id: string) {
    const work = (tails.get(id) ?? Promise.resolve()).then(async () => {
      const target = state.targets[id]
      if (!target?.pending) return
      const token = target.on || !target.token ? await delivery.token() : target.token
      if (state.targets[id] !== target) return
      if (target.token && target.token !== token) await delivery.remove(id, target.token)
      if (state.targets[id] !== target) return
      const sending = { ...target, token }
      write({ ...state, targets: { ...state.targets, [id]: sending } })
      if (target.on) await delivery.save(id, token, state.all === true)
      else await delivery.remove(id, token)
      if (state.targets[id] !== sending) return
      const targets = { ...state.targets }
      if (target.on) targets[id] = { ...sending, pending: false }
      else delete targets[id]
      write({ ...state, targets })
    })
    tails.set(id, work.then(() => {}, () => {}))
    return work
  }

  async function change(ids: string[], on: boolean, enabled = state.on) {
    const targets = { ...state.targets }
    for (const id of ids) targets[id] = { token: targets[id]?.token, on, pending: true }
    write({ ...state, on: enabled, targets })
    await Promise.all(ids.map(run))
  }

  return {
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    enable: (id: string) => change([id], true, true),
    async choose(all: boolean) {
      write({ ...state, all })
      await change(Object.keys(state.targets).filter(id => state.targets[id].on), true)
    },
    disable: (ids: string[]) => change([...new Set([...ids, ...Object.keys(state.targets)])], false, false),
    forget: (ids: string[]) => change(ids.filter(id => state.on || state.targets[id]), false),
    async reconnect(current?: string) {
      const pending = Object.keys(state.targets).filter(id => state.targets[id].pending)
      const retry = pending.filter(id => id !== current || !state.on).map(run)
      if (current && state.on) retry.push(change([current], true))
      await Promise.all(retry)
    },
  }
}
