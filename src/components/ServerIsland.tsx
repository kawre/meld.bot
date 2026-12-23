import { Cloud, CloudOff, Monitor, Plus, Settings2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIsland } from '../lib/useIsland'
import type { DesktopServer } from '../types'

type Props = {
  /** Jak przedstawia się serwer; starsze wersje tego nie robią. */
  name?: string
  online: boolean
  onSettings(): void
}

/** Ikona serwera na dole paska, która po najechaniu rozwija się w panel z wyborem serwera i ustawieniami. */
export function ServerIsland({ name, online, onSettings }: Props) {
  const { open, close, area, head } = useIsland()
  const [servers, setServers] = useState<DesktopServer[]>([])
  const { desktop } = window
  const isHere = location.protocol === 'app:'
  const Icon = isHere ? Monitor : online ? Cloud : CloudOff

  useEffect(() => {
    void desktop?.listServers?.().then(setServers)
  }, [desktop, open])
  useEffect(() => {
    if (!isHere && name) desktop?.nameServer?.(name)
  }, [desktop, isHere, name])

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
            {isHere ? 'Ten komputer' : name || location.hostname}
            <small>{online ? 'Połączono' : 'Brak połączenia'}</small>
          </span>
        </button>
        <div className="island-card" id="server-card" inert={!open}>
          <div>
            <div className="server-card">
              {servers
                .filter(({ current }) => !current)
                .map((server) => (
                  <button key={server.id} className="server-row" onClick={then(() => desktop!.pickServer!(server.id))}>
                    {server.here ? <Monitor size={17} /> : <Cloud size={17} />}
                    <span>{server.name}</span>
                  </button>
                ))}
              {desktop?.openServers && (
                <button className="server-row" onClick={then(() => desktop.openServers!('add'))}>
                  <Plus size={17} />
                  <span>Dodaj serwer</span>
                </button>
              )}
              <button className="server-row" onClick={then(onSettings)}>
                <Settings2 size={17} />
                <span>Ustawienia</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
