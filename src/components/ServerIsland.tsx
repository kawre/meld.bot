import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useIsland } from '../lib/useIsland'
import type { DesktopServer } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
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
  const { open, close, area, head } = useIsland()
  const [servers, setServers] = useState<DesktopServer[]>([])
  const { desktop } = window
  const label = useRef<HTMLElement>(null)
  /** Szerokość samej nazwy. Animacja między dwiema liczbami nie przeskakuje, a z dopasowaniem do treści tak. */
  const [room, setRoom] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => setRoom(label.current!.getBoundingClientRect().width))
    observer.observe(label.current!)
    return () => observer.disconnect()
  }, [])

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
    <div className="server-spot" style={room ? ({ '--name': `${room}px` } as CSSProperties) : undefined}>
      <div className="server-island" {...area}>
        <Press className="server-head" label="Serwer i ustawienia" aria-controls="server-card" {...head}>
          <Icon name={isHere ? 'computer' : online ? 'server' : 'serverOff'} size={17} />
          <span>
            <strong ref={label}>{name}</strong>
            <small>{online ? 'Połączono' : 'Brak połączenia'}</small>
          </span>
        </Press>
        <Round className="server-more" size="large" icon="serverSettings" label="Ustawienia serwera" inert={!open} onPress={then(onServer)} />
        <div className="island-card" id="server-card" inert={!open}>
          <div>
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
          </div>
        </div>
      </div>
    </div>
  )
}
