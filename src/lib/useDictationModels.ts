import { useEffect, useState } from 'react'
import type { DictationModel } from '../types.ts'
import { type Connection, getDictationModels } from './api.ts'

type Found = { from: string; models: DictationModel[]; error: string }

export function useDictationModels(saved: string, online: boolean, to?: Connection) {
  const [service, ask] = useState({ url: saved, key: '' })
  const [round, setRound] = useState(0)
  const [found, setFound] = useState<Found | null>(null)
  const { url, key } = service
  const from = JSON.stringify([url, key, round])
  const wanted = online && url.trim() !== ''

  useEffect(() => {
    if (!wanted) return
    let left = false
    getDictationModels({ url, key }, to).then(
      (models) => !left && setFound({ from, models, error: '' }),
      (reason: Error) => !left && setFound({ from, models: [], error: reason.message }),
    )
    return () => {
      left = true
    }
  }, [wanted, from, url, key, to])

  const current = wanted && found?.from === from ? found : null
  return {
    models: current?.models ?? [],
    error: current?.error ?? '',
    loading: wanted && !current,
    empty: current !== null && !current.error && current.models.length === 0,
    ask: (change: Partial<typeof service>) => ask((now) => ({ ...now, ...change })),
    retry: () => setRound((now) => now + 1),
  }
}

export type DictationModels = ReturnType<typeof useDictationModels>
