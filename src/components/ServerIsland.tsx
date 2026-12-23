import { useEffect, useState } from 'react'
import { OWN, useDelays } from '../lib/useDelays'
import { useIsland } from '../lib/useIsland'
import type { DesktopServer } from '../types'
import { Dot } from '../ui/Dot'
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

/** Kreski jak przy zasięgu i czas odpowiedzi. */
function Signal({ delay }: { delay?: number | null }) {
  if (delay === undefined) return null
  if (delay === null) return <span className="signal">Nie odpowiada</span>
  const level = delay < 100 ? 3 : delay < 300 ? 2 : 1
  return (
    <span className="signal" title={['Słabe połączenie', 'Średnie połączenie', 'Dobre połączenie'][level - 1]}>
      <span className="signal-bars" data-level={level} aria-hidden>
        <i />
        <i />
        <i />
      </span>
      {Math.max(delay, 1)} ms
    </span>
  )
}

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
  // Ten komputer nie ma łącza, które można zmierzyć: serwer działa w tej samej aplikacji.
  const delays = useDelays(open, others.filter(({ here }) => !here).map(({ id }) => id), !isHere && online)
  // Zerwane połączenie wychodzi na jaw dopiero po chwili, a pomiar przy otwartym panelu wykrywa je od razu.
  const connected = online && !(open && delays[OWN] === null)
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
        label={`Serwer i ustawienia: ${connected ? 'połączono' : 'brak połączenia'}`}
        trigger={
          <>
            <span className="server-face">
              <Icon name={isHere ? 'computer' : connected ? 'server' : 'serverOff'} size={17} />
              <Dot color={connected ? 'var(--good)' : 'var(--error)'} ring />
            </span>
            <strong>{name}</strong>
          </>
        }
        extra={<Round size="medium" icon="serverSettings" label="Ustawienia serwera" onPress={then(onServer)} />}
      >
        <div className="server-card">
          <Row icon="user" title="Ustawienia użytkownika" onPress={then(onUser)} />
          {(others.length > 0 || desktop?.openServers) && (
            <div className="server-head">
              <span>Serwery</span>
              {desktop?.openServers && (
                <Round size="small" icon="add" label="Dodaj serwer" onPress={then(() => desktop.openServers!('add'))} />
              )}
            </div>
          )}
          {others.map((server) => (
            <Row
              key={server.id}
              icon={server.here ? 'computer' : 'server'}
              title={server.name}
              trail={<Signal delay={delays[server.id]} />}
              onPress={then(() => desktop!.pickServer!(server.id))}
            />
          ))}
        </div>
        {/* Otwarty serwer zamyka listę i jest zaznaczony tak jak otwarta rozmowa. */}
        <div className="server-status">
          <strong>{name}</strong>
          <span>
            <b data-online={connected}>{connected ? 'Połączono' : 'Brak połączenia'}</b>
            {connected && <Signal delay={delays[OWN]} />}
          </span>
        </div>
      </DynamicIsland>
    </div>
  )
}
