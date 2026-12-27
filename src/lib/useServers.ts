import { useEffect, useState } from 'react'
import { t } from '../i18n'
import type { DesktopServer } from '../types'

/** The interface built into the app, not downloaded from a server. */
export const isHere = location.protocol === 'app:' || Boolean(window.desktop?.here)

export const titleOf = ({ here, name, label }: DesktopServer) => label ?? (here ? t('This computer') : name)

/**
 * The desktop app's servers and the name of the open one.
 * @param own how the server introduces itself; older versions do not
 */
export function useServers(own?: string) {
  const [servers, setServers] = useState<DesktopServer[]>([])
  const { desktop } = window

  useEffect(() => {
    if (!desktop?.listServers) return
    const read = () => void desktop.listServers!().then(setServers)
    read()
    // The list changes in the "Servers" window, so it may be different after coming back from it.
    window.addEventListener('focus', read)
    return () => window.removeEventListener('focus', read)
  }, [desktop])
  useEffect(() => {
    if (!isHere && own) desktop?.nameServer?.(own)
  }, [desktop, own])

  const label = servers.find(({ current }) => current)?.label
  return { servers, label, name: label ?? (isHere ? t('This computer') : own || location.hostname) }
}
