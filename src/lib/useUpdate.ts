import { useEffect, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { followBuild, renewWorker } from './renewal.ts'
import { isUnsaved, noteTyping } from './unsaved.ts'

const renew = () => renewWorker(navigator.serviceWorker)
const reload = () => location.reload()

/** Registers the service worker and returns a function that installs a new version when one is waiting. */
export function useUpdate(served: string | undefined, onUnsaved: () => void) {
  async function install() {
    if (!isUnsaved()) await renew().catch(() => {})
    if (isUnsaved()) onUnsaved()
    else reload()
  }
  const [waiting, setWaiting] = useState(false)
  const [shown] = useState(() => document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content)
  const next = served && shown && served !== shown ? served : undefined

  useEffect(() => {
    document.addEventListener('input', noteTyping)
    return () => document.removeEventListener('input', noteTyping)
  }, [])
  useEffect(() => {
    if (next) return followBuild({ build: next, isUnsaved, renew, reload, storage: () => sessionStorage })
  }, [next])

  useEffect(() => {
    if (window.desktop) return
    let registration: ServiceWorkerRegistration | undefined
    registerSW({
      immediate: true,
      onNeedRefresh: () => setWaiting(true),
      onNeedReload() {},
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
  return waiting || next ? install : null
}
