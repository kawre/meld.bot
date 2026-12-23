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

/** Ikona serwera na dole paska, zza której po najechaniu wysuwa się panel z wyborem serwera i ustawieniami. */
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
    <div className="server-spot" {...area}>
      <button className="server-head" aria-label="Serwer i ustawienia" aria-controls="server-panel" {...head}>
        <Icon size={17} />
        <span>{name}</span>
      </button>
      <div className="server-panel" id="server-panel" inert={!open}>
        <div>
          <p>
            <strong>{name}</strong>
            <small>{online ? 'Połączono' : 'Brak połączenia'}</small>
          </p>
          <button onClick={then(onServer)}>
            <Settings2 size={17} />
            <span>Ustawienia serwera</span>
          </button>
          {(others.length > 0 || desktop?.openServers) && <hr />}
          {others.map((server) => (
            <button key={server.id} onClick={then(() => desktop!.pickServer!(server.id))}>
              {server.here ? <Monitor size={17} /> : <Cloud size={17} />}
              <span>{server.name}</span>
            </button>
          ))}
          {desktop?.openServers && (
            <button onClick={then(() => desktop.openServers!('add'))}>
              <Plus size={17} />
              <span>Dodaj serwer</span>
            </button>
          )}
          <hr />
          <button onClick={then(onUser)}>
            <UserRound size={17} />
            <span>Ustawienia użytkownika</span>
          </button>
        </div>
      </div>
    </div>
  )
}
