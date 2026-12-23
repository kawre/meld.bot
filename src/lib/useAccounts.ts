import { useEffect, useRef, useState } from 'react'
import type { Provider, ProviderDetails, Status } from '../types'
import { type ApiError, type Connection, getProviderDetails, here } from './api'

export type Account = { provider: Provider; details: ProviderDetails | null; error: ApiError | null }

/** Krótki powód, dla którego konto nie działa. */
export const problemOf = ({ code }: ApiError, { via }: Provider) =>
  code === 'missing' ? `Brak programu ${via}` : code === 'setup' ? 'Trzeba się zalogować' : 'Nie udało się połączyć'

const cache = new Map<string, ProviderDetails>()
/** To samo konto na dwóch serwerach może mieć inne modele. */
const keyOf = (id: string, { origin }: Connection = here) => `${origin} ${id}`

/** Dane jednego konta, pobierane dopiero wtedy, gdy są potrzebne. Udane zostają w pamięci. */
export function useDetails(id: string | null) {
  const [found, setFound] = useState<{ id: string; value: ProviderDetails | ApiError } | null>(null)
  useEffect(() => {
    if (!id || cache.has(keyOf(id))) return
    let gone = false
    setFound(null)
    const put = (value: ProviderDetails | ApiError) => {
      if (!(value instanceof Error)) cache.set(keyOf(id), value)
      if (!gone) setFound({ id, value })
    }
    getProviderDetails(id).then(put, put)
    return () => {
      gone = true
    }
  }, [id])
  return found?.id === id ? found.value : null
}
export const cachedDetails = (id: string) => cache.get(keyOf(id))

/** Łączy się ze wszystkimi kontami naraz i oddaje ich modele albo powód, dla którego nie działają. */
export function useAccounts(status: Status | null, to?: Connection, editorOpen = false) {
  const [found, setFound] = useState<Record<string, ProviderDetails | ApiError | null>>({})
  const providers = status?.editable ? status.providers.filter(({ login }) => login) : []
  const ids = providers.map(({ id }) => id).join(' ')

  const check = (id: string) => {
    const put = (value: ProviderDetails | ApiError | null) => setFound((all) => ({ ...all, [id]: value }))
    put(null)
    getProviderDetails(id, to).then((value) => {
      cache.set(keyOf(id, to), value)
      put(value)
    }, put)
  }
  const previous = useRef('')
  useEffect(() => {
    // Odśwież wspólną listę przy otwarciu edytora, ale nie przy jego zamknięciu.
    if (ids && (ids !== previous.current || editorOpen)) ids.split(' ').forEach(check)
    previous.current = ids
  }, [ids, editorOpen])

  const accounts = providers.map((provider): Account => {
    const value = found[provider.id] ?? cache.get(keyOf(provider.id, to)) ?? null
    return value instanceof Error
      ? { provider, details: null, error: value }
      : { provider, details: value, error: null }
  })
  return { accounts, check }
}
