import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { OWN, useDelays } from '../lib/useDelays'
import { useIsland } from '../lib/useIsland'
import type { DesktopServer } from '../types'
import { Dot } from '../ui/Dot'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Icon } from '../ui/Icon'
import { names } from '../ui/names'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'

type Props = {
  name: string
  online: boolean
  /** The server has a newer release to install. */
  update: boolean
  onServer(): void
  onUser(): void
}

/** The interface built into the app, not downloaded from a server. */
const isHere = location.protocol === 'app:' || Boolean(window.desktop?.here)
/** @param own how the server introduces itself; older versions do not */
export const serverName = (own?: string) => (isHere ? t('This computer') : own || location.hostname)

/** Signal-style bars and the response time. */
function Signal({ delay }: { delay?: number | null }) {
  if (delay === undefined) return null
  if (delay === null) return <span className="signal">{t('Not responding')}</span>
  const level = delay < 100 ? 3 : delay < 300 ? 2 : 1
  return (
    <span className="signal" title={[t('Poor connection'), t('Fair connection'), t('Good connection')][level - 1]}>
      <span className="signal-bars" data-level={level} aria-hidden>
        <i />
        <i />
        <i />
      </span>
      {Math.max(delay, 1)} ms
    </span>
  )
}

/** The server icon at the bottom of the sidebar, which expands on hover into a panel with server switching and settings. */
export function ServerIsland({ name, online, update, onServer, onUser }: Props) {
  const state = useIsland()
  const { open, close } = state
  const [servers, setServers] = useState<DesktopServer[]>([])
  const { desktop } = window

  useEffect(() => {
    void desktop?.listServers?.().then(setServers)
  }, [desktop, open])
  useEffect(() => {
    // The address alone is already on the list.
    if (!isHere && name !== location.hostname) desktop?.nameServer?.(name)
  }, [desktop, name])

  const others = servers.filter(({ current }) => !current)
  // This computer has no link to measure: the server runs in the same app.
  const delays = useDelays(open, others.filter(({ here }) => !here).map(({ id }) => id), !isHere && online)
  // A broken connection only comes to light after a while, but measuring with the panel open detects it right away.
  const connected = online && !(open && delays[OWN] === null)
  const offered = update && connected
  const label = t('Server and settings: {state}', { state: connected ? t('connected') : t('no connection') })
  const then = (job: () => void) => () => {
    close()
    job()
  }

  return (
    <div className="server-spot">
      <DynamicIsland
        state={state}
        className={names('server-island', offered ? 'has-update' : undefined)}
        anchor="bottom-left"
        label={offered ? `${label}. ${t('Update available')}` : label}
        trigger={
          <>
            <span className="server-face">
              <Icon name={isHere ? 'computer' : connected ? 'server' : 'serverOff'} size={17} />
              <Dot color={connected ? 'var(--good)' : 'var(--error)'} ring />
            </span>
            <strong>{name}</strong>
          </>
        }
        extra={<Round size="medium" icon="serverSettings" label={t('Server settings')} onPress={then(onServer)} />}
      >
        <div className="server-card">
          {offered && <Row icon="down" title={t('Update available')} onPress={then(onServer)} />}
          <Row icon="user" title={t('User settings')} onPress={then(onUser)} />
          {(others.length > 0 || desktop?.openServers) && (
            <div className="server-head">
              <span>{t('Servers')}</span>
              {desktop?.openServers && (
                <Round size="small" icon="add" label={t('Add server')} onPress={then(() => desktop.openServers!('add'))} />
              )}
            </div>
          )}
          {others.map((server) => (
            <Row
              key={server.id}
              icon={server.here ? 'computer' : 'server'}
              title={server.here ? t('This computer') : server.name}
              trail={<Signal delay={delays[server.id]} />}
              onPress={then(() => desktop!.pickServer!(server.id))}
            />
          ))}
        </div>
        {/* The open server closes the list and is highlighted just like an open chat. */}
        <div className="server-status">
          <strong>{name}</strong>
          <span>
            <b data-online={connected}>{connected ? t('Connected') : t('No connection')}</b>
            {connected && <Signal delay={delays[OWN]} />}
          </span>
        </div>
      </DynamicIsland>
    </div>
  )
}
