import { type ReactNode, useState } from 'react'
import { fromServer, locale, t } from '../i18n'
import { saveSettings } from '../lib/api'
import type { Account } from '../lib/useAccounts'
import { remainingQuota, untilReset } from '../lib/quota'
import { useMinute } from '../lib/useMinute'
import { useIsland } from '../lib/useIsland'
import { type LimitState, useLimits } from '../lib/useLimits'
import type { Provider, QuotaWindow, Status } from '../types'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Round } from '../ui/Round'
import { Spinner } from '../ui/Spinner'
import { ModelIcon } from './ModelIcon'

export type View = 'agents' | 'workflows' | 'connections'

type Props = {
  accounts: Account[]
  /** The version of the server settings, sent along with a change. */
  rev?: number
  onStatus(status: Status): void
  narrow: boolean
  view?: View
  onView?(view: View): void
  hasWorkflows?: boolean
  hasConnections?: boolean
  sidebar?: boolean
  /** Title of the open chat; empty on the start screen. */
  children?: ReactNode
  onSidebar?(open: boolean): void
  onSearch?(): void
  /** A missing function means there is nowhere to go. */
  back?: () => void
  forward?: () => void
}

/** The top bar: views, navigation, the chat title and space for the window buttons. */
export function Titlebar({ accounts, rev, onStatus, narrow, view = 'agents', onView, hasWorkflows, hasConnections, sidebar, children, onSidebar, onSearch, back, forward }: Props) {
  const connected = accounts.filter(({ details }) => details)
  return (
    <>
      <div className="titlebar">
        {!narrow && (
          <div className="titlebar-left">
            {onSidebar && (
              <>
                <Round
                  size="small"
                  icon="panel"
                  label={t('Agents panel')}
                  hint={t('Agents panel (Ctrl+B)')}
                  disabled={view !== 'agents'}
                  aria-expanded={view === 'agents' ? sidebar : false}
                  aria-controls={view === 'agents' ? 'history' : undefined}
                  onPress={() => onSidebar(!sidebar)}
                />
                <i className="titlebar-sep" aria-hidden="true" />
              </>
            )}
            <div className="titlebar-views" role="navigation" aria-label={t('Views')}>
              <Round size="small" icon="agents" label={t('Agents')} hint={t('Agents')} pressed={view === 'agents'} onPress={() => onView?.('agents')} />
              {hasWorkflows && (
                <Round size="small" icon="workflow" label={t('Workflows')} hint={t('Workflows')} pressed={view === 'workflows'} onPress={() => onView?.('workflows')} />
              )}
              {hasConnections && (
                <Round size="small" icon="connections" label={t('Connections')} hint={t('Connections')} pressed={view === 'connections'} onPress={() => onView?.('connections')} />
              )}
            </div>
            <i className="titlebar-sep" aria-hidden="true" />
            <Round size="small" icon="back" label={t('Back')} disabled={!back} onPress={back} />
            <Round size="small" icon="forward" label={t('Forward')} disabled={!forward} onPress={forward} />
            {onSearch && <Round size="small" icon="search" label={t('Search')} hint={t('Search chats')} onPress={onSearch} />}
          </div>
        )}
        {children}
        {!narrow && connected.length > 0 && <div className="titlebar-right" style={{ width: connected.length * 28 + 34 }} aria-hidden="true" />}
      </div>
      {!narrow && <Subscriptions accounts={connected} rev={rev} onStatus={onStatus} />}
    </>
  )
}

const exhausted = (quota: LimitState) =>
  quota?.rejected || [quota?.fiveHour, quota?.weekly].some((w) => w && w.used >= 100)

function Subscriptions({ accounts, rev, onStatus }: Pick<Props, 'accounts' | 'rev' | 'onStatus'>) {
  const state = useIsland()
  const { limits, refresh } = useLimits(accounts.map(({ provider }) => provider.id))

  if (!accounts.length) return null
  const label = accounts.map(({ provider, details }) =>
    [provider.label, fromServer(details?.plan ?? ''), exhausted(limits[provider.id]?.quota) ? t('Limit used up') : t('Connected')].filter(Boolean).join(' · ')
  ).join(', ')

  return (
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
            : full ? t('Limit used up') : quota.fiveHour || quota.weekly ? t('Quota remaining') : t('No data from the provider')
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
              <QuotaBar hours={5} value={quota?.fiveHour} />
              <QuotaBar hours={168} value={quota?.weekly} />
              <Effort provider={provider} rev={rev} onStatus={onStatus} />
            </section>
          )
        })}
      </div>
    </DynamicIsland>
  )
}

const EFFORTS: Record<string, () => string> = { low: () => t('Low'), medium: () => t('Medium'), high: () => t('High') }

function Effort({ provider, rev, onStatus }: { provider: Provider } & Pick<Props, 'rev' | 'onStatus'>) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const field = provider.fields?.find(({ name }) => name === 'effort')
  if (!field?.options || rev === undefined) return null

  const pick = async (effort: string) => {
    if (busy || effort === field.value) return
    setBusy(true)
    setProblem('')
    try {
      onStatus(await saveSettings(provider.id, { effort }, rev))
    } catch (error) {
      setProblem(fromServer((error as Error).message))
    }
    setBusy(false)
  }

  return (
    <>
      <div className="subscription-effort" role="group" aria-label={`${t('Effort')} · ${provider.label}`} title={t('Longer thinking always uses high effort')}>
        {t('Effort')}
        <div>
          {field.options.map((effort) => (
            <Button key={effort} kind="quiet" size="tiny" label={EFFORTS[effort]?.() ?? effort} pressed={field.value === effort} aria-busy={busy} aria-disabled={busy} onPress={() => void pick(effort)} />
          ))}
        </div>
      </div>
      {problem && <p role="alert" data-full="true">{problem}</p>}
    </>
  )
}

function QuotaBar({ hours, value }: { hours: 5 | 168; value?: QuotaWindow }) {
  const { remaining, timeLeft, minutesLeft } = remainingQuota(value, hours, useMinute())
  const reset = value?.resetsAt && new Date(value.resetsAt * 1000)
  return (
    <div className="quota-row" title={reset ? t('Resets: {time}', { time: reset.toLocaleString(locale()) }) : undefined}>
      {hours === 5 ? t('5 h') : t('Week')}
      <div className="quota-track">
        {remaining !== undefined && <i style={{ width: `${remaining}%` }} />}
        {timeLeft !== undefined && <b style={{ left: `${timeLeft}%` }} />}
      </div>
      <span>{remaining === undefined ? '—' : `${remaining}%`}</span>
      {minutesLeft !== undefined && <small>{t('Resets in {time}', { time: untilReset(minutesLeft) })}</small>}
    </div>
  )
}
