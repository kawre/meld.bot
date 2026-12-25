import { useState } from 'react'
import { fromServer, t } from '../i18n'
import type { Provider, Status } from '../types'
import { saveSettings } from './api'

const names: Record<string, () => string> = { low: () => t('Low'), medium: () => t('Medium'), high: () => t('High') }
export const nameOfEffort = (effort: string) => names[effort]?.() ?? effort

const effortOf = (provider?: Provider) => provider?.fields?.find(({ name, options }) => name === 'effort' && options)

export function useEffort(provider: Provider | undefined, rev: number | undefined, onStatus: (status: Status) => void) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const field = effortOf(provider)

  async function pick(effort: string) {
    if (!provider || rev === undefined || busy) return false
    setProblem('')
    if (effort === field?.value) return true
    setBusy(true)
    try {
      onStatus(await saveSettings(provider.id, { effort }, rev))
      return true
    } catch (error) {
      setProblem(fromServer((error as Error).message))
      return false
    } finally {
      setBusy(false)
    }
  }

  return { field, busy, problem, pick }
}
