import { useEffect, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

/** Registers the service worker and returns a function that installs a new version when one is waiting. */
export function useUpdate() {
  const [install, setInstall] = useState<(() => void) | null>(null)
  useEffect(() => {
    // Electron has its files on disk and needs no service worker.
    if (window.desktop) return
    let registration: ServiceWorkerRegistration | undefined
    const update = registerSW({
      immediate: true,
      onNeedRefresh: () => setInstall(() => () => void update(true)),
      onRegisteredSW: (_url, registered) => {
        registration = registered
      },
    })
    // An installed PWA can run for weeks without a reload.
    const check = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
  return install
}
