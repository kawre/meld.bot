import { useEffect, useState } from 'react'
import { t } from '../i18n/index.ts'
import { blockDevice, type Connection, type Device, getDevices } from './api.ts'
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

  const change = (device: Device) => run(async () => {
    setDevices(await blockDevice(device.id, !device.blocked, to))
  })
  return { devices, busy, change, error: problem || error }
}

export function describeDevice(device: Device) {
  const state = device.blocked ? t('Blocked') : device.online ? t('Online') : t('Offline')
  return {
    title: `${device.legacy ? t('Older clients (grouped)') : device.name} · ${device.id.slice(0, 6)}${device.current ? ' · ' + t('This device') : ''}`,
    note: `${state} · ${t('Last login {date}', { date: new Date(device.lastLogin).toLocaleString() })}`,
    action: device.blocked ? t('Unblock') : t('Block'),
  }
}
