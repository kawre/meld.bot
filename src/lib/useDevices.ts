import { useEffect, useState } from 'react'
import { t } from '../i18n/index.ts'
import { type Connection, type Device, getDevices, revokeDevice } from './api.ts'
import { useTask } from './useSignIn.ts'

export function useDevices(active: boolean, to?: Connection) {
  const [devices, setDevices] = useState<Device[]>([])
  const [error, setError] = useState('')
  const { busy, problem, run } = useTask()

  useEffect(() => {
    if (!active || busy) return
    let closed = false
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const next = await getDevices(to)
        if (!closed) {
          setDevices(next)
          setError('')
        }
      } catch (reason) {
        if (!closed) setError((reason as Error).message)
      }
      if (!closed) timer = setTimeout(refresh, 5000)
    }
    void refresh()
    return () => {
      closed = true
      clearTimeout(timer)
    }
  }, [active, busy, to])

  const revoke = (device: Device) => run(async () => {
    setDevices(await revokeDevice(device.id, to))
  })
  return { devices, busy, revoke, error: problem || error }
}

export function describeDevice(device: Device) {
  const state = device.online ? t('Online') : t('Offline')
  return {
    title: `${device.name} · ${device.id.slice(0, 6)}${device.current ? ' · ' + t('This device') : ''}`,
    note: `${state} · ${t('Last login {date}', { date: new Date(device.lastLogin).toLocaleString() })}`,
    action: t('Revoke'),
  }
}
