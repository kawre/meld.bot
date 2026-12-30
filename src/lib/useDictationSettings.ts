import { useEffect, useState } from 'react'
import { type Connection, getDictation, getSpeech } from './api.ts'

function useServiceSettings<T>(load: (to?: Connection) => Promise<T>, online: boolean, to?: Connection) {
  const [settings, setSettings] = useState<T | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!online) return
    let left = false
    load(to).then((next) => {
      if (left) return
      setSettings(next)
      setError('')
    }, (reason: Error) => !left && setError(reason.message))
    return () => {
      left = true
    }
  }, [load, online, to])
  return { settings, setSettings, error, loading: online && !settings && !error }
}

export const useDictationSettings = (online: boolean, to?: Connection) => useServiceSettings(getDictation, online, to)
export const useSpeechSettings = (online: boolean, to?: Connection) => useServiceSettings(getSpeech, online, to)
