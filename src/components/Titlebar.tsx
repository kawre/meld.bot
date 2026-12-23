import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { getLimits } from '../lib/api'
import type { Account } from '../lib/useAccounts'
import { useIsland } from '../lib/useIsland'
import type { Quota, QuotaWindow } from '../types'
import { Dot } from '../ui/Dot'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Round } from '../ui/Round'
import { ModelIcon } from './ModelIcon'

type Props = {
  accounts: Account[]
  narrow: boolean
  sidebar: boolean
  /** Tytuł otwartej rozmowy; na ekranie startowym pusto. */
  children?: ReactNode
  onSidebar(open: boolean): void
  onSearch(): void
  /** Brak funkcji oznacza, że nie ma dokąd przejść. */
  back?: () => void
  forward?: () => void
}

/** Górny pasek: nawigacja, tytuł rozmowy i miejsce na przyciski okna. */
export function Titlebar({ accounts, narrow, sidebar, children, onSidebar, onSearch, back, forward }: Props) {
  return (
    <div className="titlebar">
      {!narrow && (
        <div className="titlebar-left">
          <Round
            size="small"
            icon="panel"
            label="Panel agentów"
            hint="Panel agentów (Ctrl+B)"
            aria-expanded={sidebar}
            aria-controls="history"
            onPress={() => onSidebar(!sidebar)}
          />
          <Round size="small" icon="back" label="Wstecz" disabled={!back} onPress={back} />
          <Round size="small" icon="forward" label="Dalej" disabled={!forward} onPress={forward} />
          <Round size="small" icon="search" label="Szukaj" hint="Szukaj rozmów" onPress={onSearch} />
        </div>
      )}
      {children}
      {!narrow && <Subscriptions accounts={accounts.filter(({ details }) => details)} />}
    </div>
  )
}

type LimitState = Quota | null | undefined
const exhausted = (quota: LimitState) =>
  quota?.rejected || [quota?.fiveHour, quota?.weekly].some((w) => w && w.used >= 100)

function Subscriptions({ accounts }: { accounts: Account[] }) {
  const state = useIsland()
  const { open } = state
  const [limits, setLimits] = useState<Record<string, { quota: LimitState; busy: boolean }>>({})
  const pending = useRef(new Map<string, AbortController>())
  const ids = accounts.map(({ provider }) => provider.id).join(' ')

  const refresh = useCallback(async (id: string) => {
    if (pending.current.has(id)) return
    const request = new AbortController()
    pending.current.set(id, request)
    setLimits((all) => ({ ...all, [id]: { quota: all[id]?.quota, busy: true } }))
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)])
    const quota = await getLimits(id, signal).catch(() => null)
    if (request.signal.aborted) return
    pending.current.delete(id)
    setLimits((all) => ({ ...all, [id]: { quota, busy: false } }))
  }, [])

  useEffect(() => {
    if (!open || !ids) return
    const requests = pending.current
    const refreshAll = () => ids.split(' ').forEach(refresh)
    refreshAll()
    const timer = setInterval(refreshAll, 30000)
    return () => {
      clearInterval(timer)
      requests.forEach((request) => request.abort())
      requests.clear()
    }
  }, [open, ids, refresh])

  if (!accounts.length) return null
  const label = accounts.map(({ provider, details }) =>
    [provider.label, details?.plan, exhausted(limits[provider.id]?.quota) ? 'Limit wyczerpany' : 'Połączono'].filter(Boolean).join(' · ')
  ).join(', ')

  return (
    <div className="titlebar-right" style={{ width: accounts.length * 28 + 34 }}>
      <DynamicIsland
        state={state}
        className="subscriptions"
        anchor="top-right"
        label={label}
        extra={<strong>Subskrypcje</strong>}
        trigger={accounts.map(({ provider }) => (
          <span className="titlebar-account" key={provider.id}>
            <ModelIcon provider={provider.id} size={17} />
            <Dot color={exhausted(limits[provider.id]?.quota) ? 'var(--error)' : 'var(--good)'} ring />
          </span>
        ))}
      >
        <div className="subscription-card">
          {accounts.map(({ provider, details }) => {
            const { quota, busy } = limits[provider.id] ?? {}
            const full = exhausted(quota)
            const note = quota === null ? 'Nie udało się pobrać limitów' : !quota ? 'Sprawdzam limity…'
              : full ? 'Limit wyczerpany' : quota.fiveHour || quota.weekly ? 'Wykorzystanie limitów' : 'Brak danych od dostawcy'
            return (
              <section key={provider.id}>
                <div className="subscription-name">
                  <ModelIcon provider={provider.id} size={18} />
                  <span>{provider.label} <small>{details?.plan}</small></span>
                  <Round
                    icon="retry"
                    size="small"
                    label={`Odśwież limity · ${provider.label}`}
                    aria-busy={!!busy}
                    aria-disabled={!!busy}
                    onPress={() => void refresh(provider.id)}
                  />
                </div>
                <p data-full={full}>{note}</p>
                <QuotaBar label="5 godz." value={quota?.fiveHour} />
                <QuotaBar label="Tydzień" value={quota?.weekly} />
              </section>
            )
          })}
        </div>
      </DynamicIsland>
    </div>
  )
}

function QuotaBar({ label, value }: { label: string; value?: QuotaWindow }) {
  const used = value && Math.min(100, Math.max(0, value.used))
  const reset = value?.resetsAt && new Date(value.resetsAt * 1000)
  return (
    <div className="quota-row" title={reset ? `Odnowienie: ${reset.toLocaleString('pl')}` : undefined}>
      {label}
      <div className="quota-track">
        {used !== undefined && <i data-full={used >= 100} style={{ width: `${used}%` }} />}
      </div>
      <span>{used === undefined ? '—' : `${used}%`}</span>
    </div>
  )
}
