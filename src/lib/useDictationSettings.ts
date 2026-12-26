import { useEffect, useState } from 'react'
import type { Dictation } from '../types.ts'
import { type Connection, getDictation } from './api.ts'

export function useDictationSettings(online: boolean, to?: Connection) {
  const [settings, setSettings] = useState<Dictation | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!online) return
    let left = false
    getDictation(to).then((next) => {
      if (left) return
      setSettings(next)
      setError('')
    }, (reason: Error) => !left && setError(reason.message))
    return () => {
      left = true
    }
  }, [online, to])
  return { settings, setSettings, error, loading: online && !settings && !error }
}
