import { useEffect, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

/** Rejestruje service workera i zwraca funkcję instalującą nową wersję, gdy ta czeka. */
export function useUpdate() {
  const [install, setInstall] = useState<(() => void) | null>(null)
  useEffect(() => {
    // Electron ma pliki na dysku i service workera nie potrzebuje.
    if (window.desktop) return
    let registration: ServiceWorkerRegistration | undefined
    const update = registerSW({
      immediate: true,
      onNeedRefresh: () => setInstall(() => () => void update(true)),
      onRegisteredSW: (_url, registered) => {
        registration = registered
      },
    })
    // Zainstalowana PWA potrafi działać tygodniami bez przeładowania.
    const check = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
  return install
}
