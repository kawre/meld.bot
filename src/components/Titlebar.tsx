import type { ReactNode } from 'react'
import { fromServer, locale, t } from '../i18n'
import type { Account } from '../lib/useAccounts'
import { remainingQuota, untilReset } from '../lib/quota'
import { useMinute } from '../lib/useMinute'
import { useIsland } from '../lib/useIsland'
import { type LimitState, useLimits } from '../lib/useLimits'
import type { QuotaWindow } from '../types'
import { Dot } from '../ui/Dot'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Round } from '../ui/Round'
import { ModelIcon } from './ModelIcon'

export type View = 'agents' | 'workflows' | 'connections'

type Props = {
  accounts: Account[]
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
export function Titlebar({ accounts, narrow, view = 'agents', onView, hasWorkflows, hasConnections, sidebar, children, onSidebar, onSearch, back, forward }: Props) {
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
      {!narrow && <Subscriptions accounts={connected} />}
    </>
  )
}

const exhausted = (quota: LimitState) =>
  quota?.rejected || [quota?.fiveHour, quota?.weekly].some((w) => w && w.used >= 100)

function Subscriptions({ accounts }: Pick<Props, 'accounts'>) {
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
      extra={<><strong>{t('Subscriptions')}</strong><small>{t('Quota remaining')}</small></>}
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
          const known = quota === undefined || quota?.fiveHour || quota?.weekly
          const note = quota === null ? t('Could not fetch the limits') : !quota ? t('Checking limits…')
            : full ? t('Limit used up') : known ? '' : t('No data from the provider')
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
              {note && <p data-full={full}>{note}</p>}
              {known && (
                <>
                  <QuotaBar hours={5} value={quota?.fiveHour} />
                  <QuotaBar hours={168} value={quota?.weekly} />
                </>
              )}
            </section>
          )
        })}
      </div>
    </DynamicIsland>
  )
}

function QuotaBar({ hours, value }: { hours: 5 | 168; value?: QuotaWindow }) {
  const { remaining, timeLeft, minutesLeft } = remainingQuota(value, hours, useMinute())
  const reset = value?.resetsAt && new Date(value.resetsAt * 1000)
  const about = [
    reset && t('Resets: {time}', { time: reset.toLocaleString(locale()) }),
    timeLeft !== undefined && t('The mark shows how much time is left'),
  ].filter(Boolean).join('\n')
  return (
    <div className="quota-row" data-empty={remaining === 0} title={about || undefined}>
      <span>{hours === 5 ? t('5 h') : t('Week')}</span>
      <small>{minutesLeft !== undefined && t('Resets in {time}', { time: untilReset(minutesLeft) })}</small>
      {remaining === undefined ? <small>—</small> : <strong>{remaining}%</strong>}
      <div className="quota-track">
        {remaining !== undefined && timeLeft !== undefined && timeLeft > remaining && <i className="quota-gap" style={{ width: `${timeLeft}%` }} />}
        {remaining !== undefined && <i className="quota-left" style={{ width: `${remaining}%` }} />}
        {timeLeft !== undefined && <b style={{ left: `${timeLeft}%` }} />}
      </div>
    </div>
  )
}
