const TRIED = 'meldbot.reloadedFor'
const PAUSE = 2000

type Renewal = {
  build: string
  isUnsaved(): boolean
  renew(): Promise<void>
  reload(): void
  storage(): Pick<Storage, 'getItem' | 'setItem'>
}

const until = (worker: ServiceWorker, states: ServiceWorkerState[]) =>
  new Promise<void>((resolve) => {
    const look = () => {
      if (!states.includes(worker.state)) return
      worker.removeEventListener('statechange', look)
      resolve()
    }
    worker.addEventListener('statechange', look)
    look()
  })

export async function renewWorker(workers: ServiceWorkerContainer | undefined) {
  const registration = await workers?.getRegistration()
  if (!registration) return
  await registration.update()
  if (registration.installing) await until(registration.installing, ['installed', 'activating', 'activated', 'redundant'])
  const { waiting } = registration
  if (!waiting) return
  waiting.postMessage({ type: 'SKIP_WAITING' })
  await until(waiting, ['activated', 'redundant'])
}

export function followBuild({ build, isUnsaved, renew, reload, storage }: Renewal) {
  let over = false
  let busy = false
  let timer: ReturnType<typeof setInterval> | undefined
  const stop = () => {
    over = true
    clearInterval(timer)
  }

  async function attempt() {
    if (busy || isUnsaved()) return
    busy = true
    await renew().catch(() => {})
    busy = false
    if (over || isUnsaved()) return
    stop()
    try {
      storage().setItem(TRIED, build)
    } catch {
      return
    }
    reload()
  }

  try {
    if (storage().getItem(TRIED) === build) return stop
  } catch {
    return stop
  }
  timer = setInterval(() => void attempt(), PAUSE)
  void attempt()
  return stop
}
