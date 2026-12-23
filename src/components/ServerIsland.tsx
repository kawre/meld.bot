import { Cloud, CloudOff, Monitor, Plus, Settings2, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIsland } from '../lib/useIsland'
import type { DesktopServer } from '../types'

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

  const Icon = isHere ? Monitor : online ? Cloud : CloudOff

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
      <div className="server-island" {...area}>
        <button className="server-row server-head" aria-label="Serwer i ustawienia" aria-controls="server-card" {...head}>
          <Icon size={17} />
          <span>
            {name}
            <small>{online ? 'Połączono' : 'Brak połączenia'}</small>
          </span>
        </button>
        <div className="island-card" id="server-card" inert={!open}>
          <div>
            <div className="server-card">
              <button className="server-row" onClick={then(onUser)}>
                <UserRound size={17} />
                <span>Ustawienia użytkownika</span>
              </button>
              <hr />
              {others.map((server) => (
                <button key={server.id} className="server-row" onClick={then(() => desktop!.pickServer!(server.id))}>
                  {server.here ? <Monitor size={17} /> : <Cloud size={17} />}
                  <span>{server.name}</span>
                </button>
              ))}
              {desktop?.openServers && (
                <>
                  <button className="server-row" onClick={then(() => desktop.openServers!('add'))}>
                    <Plus size={17} />
                    <span>Dodaj serwer</span>
                  </button>
                  <hr />
                </>
              )}
              <button className="server-row" onClick={then(onServer)}>
                <Settings2 size={17} />
                <span>Ustawienia serwera</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
