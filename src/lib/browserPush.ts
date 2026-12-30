const preference = 'meldbot.notifications'
const everything = 'meldbot.notifications.all'
const removal = 'meldbot.notifications.remove'

export function browserPush(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, delivery: {
  subscribe(key: string): Promise<void>
  subscription(): Promise<PushSubscription | null | undefined>
  remove(endpoint: string): Promise<void>
}) {
  let tail = Promise.resolve()
  let revision = 0
  const wanted = () => storage.getItem(preference) === 'true'

  function sync(key?: string) {
    const attempt = revision
    const work = tail.then(async () => {
      const pending = storage.getItem(removal)
      if (pending !== null) {
        const found = await delivery.subscription()
        const endpoint = pending || found?.endpoint
        if (endpoint) {
          storage.setItem(removal, endpoint)
          if (found?.endpoint === endpoint) await found.unsubscribe()
          await delivery.remove(endpoint)
        }
        storage.removeItem(removal)
      }
      if (attempt === revision && key && wanted()) await delivery.subscribe(key)
    })
    tail = work.catch(() => {})
    return work
  }

  return {
    wanted,
    all: () => storage.getItem(everything) === 'true',
    setAll(all: boolean) {
      revision++
      storage.setItem(everything, JSON.stringify(all))
    },
    sync,
    pause() {
      revision++
      if (storage.getItem(removal) === null) storage.setItem(removal, '')
      return sync()
    },
    set(on: boolean, desktop = false) {
      revision++
      if (!desktop && !on && storage.getItem(removal) === null) storage.setItem(removal, '')
      storage.setItem(preference, JSON.stringify(on))
    },
  }
}
