import { ArrowLeft, Check, Monitor, Plus, QrCode, Server as ServerIcon, X } from 'lucide-react'
import { type ReactNode, useEffect, useEffectEvent, useState } from 'react'
import { Avatar } from '../components/Agents'
import { Scanner } from './Scanner'
import { checkServer, connectTo, type Found, type List, listServers, pickServer, removeServer, scanServer } from './servers'

type Step = { name: 'list' } | { name: 'address' } | { name: 'code'; server: Found } | { name: 'scan'; from: Step }

/** Łączenie z serwerem: lista → kod QR z adresem i kodem albo adres, a po sprawdzeniu połączenia kod → otwarcie. */
export function Connect({ initial }: { initial: List }) {
  const [list, setList] = useState(initial)
  const here = list.servers.find(({ id }) => id === list.current)!
  const [step, setStep] = useState<Step>(initial.servers.length > 1 && !initial.add ? { name: 'list' } : { name: 'address' })
  const [address, setAddress] = useState(initial.renew ? here.url : '')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initial.problem ?? '')

  async function run(job: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await job()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function go(next: Step) {
    setError('')
    setStep(next)
  }

  const check = (text: string) =>
    run(async () => {
      const server = await checkServer(text)
      if (server.open || server.code) return connectTo(server.url, server.code)
      setCode('')
      setStep({ name: 'code', server })
    })

  // Serwer odrzucił zapisany kod: od razu pytamy o nowy.
  const renew = useEffectEvent(() => {
    setStep({ name: 'address' })
    void check(here.url)
  })
  useEffect(() => {
    if (initial.renew) renew()
  }, [initial])

  const scan = (text: string) =>
    run(async () => {
      const server = await scanServer(text)
      await connectTo(server.url, server.code)
    })

  const problem = error && (
    <p className="error" role="alert">
      {error}
    </p>
  )

  if (step.name === 'list') {
    return (
      <Frame>
        <h1>Serwery</h1>
        <p>Rozmowy i agenci są na serwerze. Każdy serwer ma własne.</p>
        {problem}
        <ul className="servers">
          {list.servers.map(({ id, name, url }) => {
            const local = url.startsWith('app:')
            const Icon = local ? Monitor : ServerIcon
            return (
              <li key={id}>
                <button className="server" disabled={busy} onClick={() => void run(() => pickServer(id))}>
                  <Icon size={18} />
                  <span>
                    <strong>{name}</strong>
                    <small>{local ? 'Działa, gdy aplikacja jest otwarta' : url}</small>
                  </span>
                  {id === list.current && <Check size={17} aria-label="Otwarty" />}
                </button>
                {!local && id !== list.current && (
                  <button
                    className="icon"
                    aria-label={`Usuń z listy: ${name}`}
                    title="Usuń z listy"
                    onClick={() => void run(async () => {
                      await removeServer(id)
                      setList(await listServers())
                    })}
                  >
                    <X size={16} />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        <button className="primary" onClick={() => go({ name: 'address' })}>
          <Plus size={17} /> Dodaj serwer
        </button>
      </Frame>
    )
  }

  if (step.name === 'address') {
    return (
      <Frame onBack={() => go({ name: 'list' })} back="Lista serwerów">
        <Avatar size={112} plush />
        <h1>Połącz z serwerem</h1>
        <p>W kodzie QR jest adres i kod dostępu. Pokaże go połączone urządzenie: Ustawienia serwera → Połącz urządzenie.</p>
        <button className="scan" disabled={busy} onClick={() => go({ name: 'scan', from: step })}>
          <QrCode size={19} /> Zeskanuj kod QR
        </button>
        <div className="or">albo wpisz adres</div>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void check(address)
          }}
        >
          <input
            aria-label="Adres serwera"
            placeholder="meldbot.twoja-siec.ts.net"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            required
          />
          {problem}
          <button className="primary" disabled={busy}>
            {busy ? 'Sprawdzam połączenie…' : 'Dalej'}
          </button>
        </form>
      </Frame>
    )
  }

  if (step.name === 'scan') {
    return (
      <Frame onBack={() => go(step.from)} back="Wróć">
        <h1>Zeskanuj kod QR</h1>
        <Scanner
          onText={(text) => void scan(text)}
          onProblem={(message) => {
            setStep(step.from)
            setError(message)
          }}
        />
        {problem || <p role="status">{busy ? 'Łączę…' : 'Pokaż kod kamerze tego komputera.'}</p>}
      </Frame>
    )
  }

  const { server } = step
  return (
    <Frame onBack={() => go({ name: 'address' })} back="Zmień adres">
      <p className="connected" role="status">
        <Check size={15} /> Połączono z {server.name}
      </p>
      <h1>Podaj kod dostępu</h1>
      <button className="scan" disabled={busy} onClick={() => go({ name: 'scan', from: step })}>
        <QrCode size={19} /> Zeskanuj kod QR
      </button>
      <div className="or">albo</div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const text = code.trim()
          // Ktoś może wkleić tu cały link spod kodu QR.
          if (/^https?:\/\//i.test(text)) void scan(text)
          else void run(() => connectTo(server.url, text))
        }}
      >
        <input
          aria-label="Kod dostępu"
          placeholder="Wpisz kod"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          required
        />
        {problem}
        <button className="primary" disabled={busy}>
          {busy ? 'Łączę…' : 'Połącz'}
        </button>
      </form>
      <details>
        <summary>Gdzie znajdę kod?</summary>
        <p>
          Na urządzeniu, które już jest połączone: Ustawienia serwera → Połącz urządzenie. Albo na serwerze, poleceniem <code>npm run code</code>.
        </p>
      </details>
    </Frame>
  )
}

function Frame({ onBack, back, children }: { onBack?(): void; back?: string; children: ReactNode }) {
  return (
    <div className="connect">
      <div className="titlebar">
        {onBack && (
          <button className="icon" aria-label={back} title={back} onClick={onBack}>
            <ArrowLeft size={17} />
          </button>
        )}
      </div>
      <main>{children}</main>
    </div>
  )
}
