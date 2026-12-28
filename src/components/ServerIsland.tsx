import { t } from '../i18n'
import { OWN, useDelays } from '../lib/useDelays'
import { useIsland } from '../lib/useIsland'
import { isHere, titleOf } from '../lib/useServers'
import type { DesktopServer } from '../types'
import { Dot } from '../ui/Dot'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Icon } from '../ui/Icon'
import { names } from '../ui/names'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'

type Props = {
  name: string
  /** All servers of the desktop app, with the open one. */
  servers: DesktopServer[]
  online: boolean
  /** The server has a newer release to install. */
  update: boolean
  updating?: boolean
  onServer(): void
  onUser(): void
}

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
export function ServerIsland({ name, servers, online, update, updating, onServer, onUser }: Props) {
  const state = useIsland()
  const { open, close } = state
  const { desktop } = window

  const others = servers.filter(({ current }) => !current)
  // This computer has no link to measure: the server runs in the same app.
  const delays = useDelays(open, others.filter(({ here }) => !here).map(({ id }) => id), !isHere && online)
  // A broken connection only comes to light after a while, but measuring with the panel open detects it right away.
  const connected = online && !(open && delays[OWN] === null)
  const offered = update && connected
  const label = t('Server and settings: {state}', { state: updating ? t('Updating…') : connected ? t('connected') : t('no connection') })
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
              <Icon name={isHere ? 'computer' : connected || updating ? 'server' : 'serverOff'} size={17} />
              <Dot color={updating ? 'var(--muted)' : connected ? 'var(--good)' : 'var(--error)'} ring />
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
                <div>
                  {others.length > 0 && <Round size="small" icon="edit" label={t('Manage servers')} onPress={then(() => desktop.openServers!())} />}
                  <Round size="small" icon="add" label={t('Add server')} onPress={then(() => desktop.openServers!('add'))} />
                </div>
              )}
            </div>
          )}
          {others.map((server) => (
            <Row
              key={server.id}
              icon={server.here ? 'computer' : 'server'}
              title={titleOf(server)}
              trail={<Signal delay={delays[server.id]} />}
              onPress={then(() => desktop!.pickServer!(server.id))}
            />
          ))}
        </div>
        {/* The open server closes the list and is highlighted just like an open chat. */}
        <div className="server-status">
          <strong>{name}</strong>
          <span>
            <b data-online={connected || updating}>{updating ? t('Updating…') : connected ? t('Connected') : t('No connection')}</b>
            {connected && <Signal delay={delays[OWN]} />}
          </span>
        </div>
      </DynamicIsland>
    </div>
  )
}
