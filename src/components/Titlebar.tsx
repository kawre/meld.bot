import type { ReactNode } from 'react'
import { fromServer, locale, t } from '../i18n'
import type { Account } from '../lib/useAccounts'
import { useIsland } from '../lib/useIsland'
import { type LimitState, useLimits } from '../lib/useLimits'
import type { QuotaWindow } from '../types'
import { Dot } from '../ui/Dot'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Round } from '../ui/Round'
import { Spinner } from '../ui/Spinner'
import { ModelIcon } from './ModelIcon'

type Props = {
  accounts: Account[]
  narrow: boolean
  sidebar: boolean
  /** Title of the open chat; empty on the start screen. */
  children?: ReactNode
  onSidebar(open: boolean): void
  onSearch(): void
  /** Missing when the server has no workflows. */
  onWorkflows?(): void
  /** The workflows are open. */
  workflows: boolean
  /** A missing function means there is nowhere to go. */
  back?: () => void
  forward?: () => void
}

/** The top bar: navigation, the chat title and space for the window buttons. */
export function Titlebar({ accounts, narrow, sidebar, children, workflows, onSidebar, onSearch, onWorkflows, back, forward }: Props) {
  return (
    <div className="titlebar">
      {!narrow && (
        <div className="titlebar-left">
          <Round
            size="small"
            icon="panel"
            label={t('Agents panel')}
            hint={t('Agents panel (Ctrl+B)')}
            aria-expanded={sidebar}
            aria-controls="history"
            onPress={() => onSidebar(!sidebar)}
          />
          <Round size="small" icon="back" label={t('Back')} disabled={!back} onPress={back} />
          <Round size="small" icon="forward" label={t('Forward')} disabled={!forward} onPress={forward} />
          <Round size="small" icon="search" label={t('Search')} hint={t('Search chats')} onPress={onSearch} />
          {onWorkflows && <Round className="titlebar-flows" size="small" icon="workflow" label={t('Workflows')} pressed={workflows} onPress={onWorkflows} />}
        </div>
      )}
      {children}
      {!narrow && <Subscriptions accounts={accounts.filter(({ details }) => details)} />}
    </div>
  )
}

const exhausted = (quota: LimitState) =>
  quota?.rejected || [quota?.fiveHour, quota?.weekly].some((w) => w && w.used >= 100)

function Subscriptions({ accounts }: { accounts: Account[] }) {
  const state = useIsland()
  const { limits, refresh } = useLimits(accounts.map(({ provider }) => provider.id))

  if (!accounts.length) return null
  const label = accounts.map(({ provider, details }) =>
    [provider.label, fromServer(details?.plan ?? ''), exhausted(limits[provider.id]?.quota) ? t('Limit used up') : t('Connected')].filter(Boolean).join(' · ')
  ).join(', ')

  return (
    <div className="titlebar-right" style={{ width: accounts.length * 28 + 34 }}>
      <DynamicIsland
        state={state}
        className="subscriptions"
        anchor="top-right"
        label={label}
        extra={<strong>{t('Subscriptions')}</strong>}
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
            const note = quota === null ? t('Could not fetch the limits') : !quota ? t('Checking limits…')
              : full ? t('Limit used up') : quota.fiveHour || quota.weekly ? t('Limits used') : t('No data from the provider')
            return (
              <section key={provider.id}>
                <div className="subscription-name">
                  <ModelIcon provider={provider.id} size={18} />
                  <span>{provider.label} <small>{fromServer(details?.plan ?? '')}</small></span>
                  <Round
                    icon="retry"
                    size="small"
                    label={t('Refresh limits · {name}', { name: provider.label })}
                    aria-busy={!!busy}
                    aria-disabled={!!busy}
                    onPress={() => void refresh(provider.id)}
                  />
                </div>
                <p data-full={full}>{quota === undefined && <Spinner />}{note}</p>
                <QuotaBar label={t('5 h')} value={quota?.fiveHour} />
                <QuotaBar label={t('Week')} value={quota?.weekly} />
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
    <div className="quota-row" title={reset ? t('Resets: {time}', { time: reset.toLocaleString(locale()) }) : undefined}>
      {label}
      <div className="quota-track">
        {used !== undefined && <i data-full={used >= 100} style={{ width: `${used}%` }} />}
      </div>
      <span>{used === undefined ? '—' : `${used}%`}</span>
    </div>
  )
}
