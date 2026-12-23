import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n/index.ts'
import type { Provider, ProviderDetails, Status } from '../types'
import { type ApiError, type Connection, getProviderDetails, here } from './api'

export type Account = { provider: Provider; details: ProviderDetails | null; error: ApiError | null }

/** A short reason why the account does not work. */
export const problemOf = ({ code }: ApiError, { via }: Provider) =>
  code === 'missing' ? t('{name} is missing', { name: via ?? '' }) : code === 'setup' ? t('Sign-in needed') : t('Could not connect')

const cache = new Map<string, ProviderDetails>()
/** The same account can have different models on two servers. */
const keyOf = (id: string, { origin }: Connection = here) => `${origin} ${id}`

/** Data of one account, fetched only when needed. Successful results stay in memory. */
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

/** Connects to all accounts at once and returns their models, or the reason they do not work. */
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
    // Refresh the shared list when the editor opens, but not when it closes.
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
