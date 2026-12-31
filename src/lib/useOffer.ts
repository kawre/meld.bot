import { useEffect, useState } from 'react'
import type { Connection } from './api.ts'

type Service = { url: string; key: string }

/** What a service of the server offers, asked again whenever its address or key changes. */
export function useOffer<T>(load: (service: Service, to?: Connection) => Promise<T>, saved: string, { online, fallback = '', to }: { online: boolean; fallback?: string; to?: Connection }) {
  const [service, ask] = useState<Service>({ url: saved, key: '' })
  const [round, setRound] = useState(0)
  const [found, setFound] = useState<{ from: string; offer: T | null; error: string } | null>(null)
  const { url, key } = service
  const from = JSON.stringify([url, key, fallback, round])
  const wanted = online && (url.trim() || fallback) !== ''

  useEffect(() => {
    if (!wanted) return
    let left = false
    load({ url, key }, to).then(
      (offer) => !left && setFound({ from, offer, error: '' }),
      (reason: Error) => !left && setFound({ from, offer: null, error: reason.message }),
    )
    return () => {
      left = true
    }
  }, [load, wanted, from, url, key, to])

  const current = wanted && found?.from === from ? found : null
  return {
    offer: current?.offer ?? null,
    error: current?.error ?? '',
    loading: wanted && !current,
    ask: (change: Partial<Service>) => ask((now) => ({ ...now, ...change })),
    retry: () => setRound((now) => now + 1),
  }
}
