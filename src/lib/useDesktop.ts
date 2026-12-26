import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../i18n/index.ts'
import type { DesktopInput } from '../types.ts'
import { type Connection, sendDesktop, watchDesktop } from './api.ts'
import { createSender } from './desktop.ts'
import { followLive } from './live.ts'

const RENEW = 30_000
const newDevice = () => Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('-')

export function useDesktop(on: boolean, to?: Connection) {
  const [device] = useState(newDevice)
  const [image, setImage] = useState<string>()
  const [holder, setHolder] = useState<string | null>(null)
  const [lost, setLost] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const sender = useRef<ReturnType<typeof createSender>>(undefined)
  const wanted = useRef(false)
  const mine = holder === device

  useEffect(() => {
    const own = createSender((input) => sendDesktop(device, input, to), setFailure)
    sender.current = own
    return () => {
      own.close()
      if (wanted.current) void sendDesktop(device, { action: 'release' }, to).catch(() => {})
      wanted.current = false
    }
  }, [device, to])

  useEffect(() => {
    if (!on) return
    return followLive(
      (signal, onSign) => watchDesktop(signal, onSign, to),
      (event) => {
        setLost(undefined)
        setHolder(event.holder)
        if (event.image) setImage(event.image)
      },
      (problem) => setLost(problem && 'code' in problem && problem.code === 'missing' ? problem.message : t('No connection to the computer. Trying again…')),
    )
  }, [on, to])

  useEffect(() => {
    if (!mine) return
    const timer = setInterval(() => wanted.current && sender.current?.send({ action: 'keep' }), RENEW)
    return () => clearInterval(timer)
  }, [mine])

  const control = useCallback((human: boolean) => {
    wanted.current = human
    sender.current?.send({ action: human ? 'take' : 'release' })
  }, [])
  const send = useCallback((...inputs: DesktopInput[]) => sender.current?.send(...inputs), [])
  return { image: image && `data:image/jpeg;base64,${image}`, problem: lost ?? failure, mode: mine ? 'mine' : holder ? 'elsewhere' : 'agents', control, send } as const
}
