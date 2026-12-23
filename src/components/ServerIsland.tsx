import { useEffect, useState } from 'react'
import { useIsland } from '../lib/useIsland'
import type { DesktopServer } from '../types'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'

type Props = {
  name: string
  online: boolean
  onServer(): void
  onUser(): void
}

/** Interfejs wbudowany w aplikację, a nie pobrany z serwera. */
const isHere = location.protocol === 'app:'
/** @param own jak przedstawia się serwer; starsze wersje tego nie robią */
export const serverName = (own?: string) => (isHere ? 'Ten komputer' : own || location.hostname)

/** Ikona serwera na dole paska, która po najechaniu rozwija się w panel z wyborem serwera i ustawieniami. */
export function ServerIsland({ name, online, onServer, onUser }: Props) {
  const state = useIsland()
  const { open, close } = state
  const [servers, setServers] = useState<DesktopServer[]>([])
  const { desktop } = window

  useEffect(() => {
    void desktop?.listServers?.().then(setServers)
  }, [desktop, open])
  useEffect(() => {
    // Sam adres jest już na liście.
    if (!isHere && name !== location.hostname) desktop?.nameServer?.(name)
  }, [desktop, name])

  const others = servers.filter(({ current }) => !current)
  const then = (job: () => void) => () => {
    close()
    job()
  }

  return (
    <div className="server-spot">
      <DynamicIsland
        state={state}
        className="server-island"
        anchor="bottom-left"
        label="Serwer i ustawienia"
        trigger={
          <>
            <Icon name={isHere ? 'computer' : online ? 'server' : 'serverOff'} size={17} />
            <strong>{name}</strong>
          </>
        }
        extra={<Round size="medium" icon="serverSettings" label="Ustawienia serwera" onPress={then(onServer)} />}
      >
        <div className="server-card">
          <Row icon="user" title="Ustawienia użytkownika" onPress={then(onUser)} />
          {(others.length > 0 || desktop?.openServers) && <hr />}
          {others.map((server) => (
            <Row
              key={server.id}
              icon={server.here ? 'computer' : 'server'}
              title={server.name}
              onPress={then(() => desktop!.pickServer!(server.id))}
            />
          ))}
          {desktop?.openServers && (
            <Row icon="add" title="Dodaj serwer" onPress={then(() => desktop.openServers!('add'))} />
          )}
        </div>
        <div className="server-status">
          <strong>{name}</strong>
          {online ? 'Połączono' : 'Brak połączenia'}
        </div>
      </DynamicIsland>
    </div>
  )
}
