import { type ReactNode, useEffect, useEffectEvent, useState } from 'react'
import { readQr } from '../../core/link.js'
import { Avatar } from '../components/Agents'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { Scanner } from './Scanner'
import { checkServer, connectTo, type Found, INSTALL, type List, listServers, pickServer, removeServer } from './servers'

/** `full`: obok adresu jest też pole na kod, bo oba są z kodu QR. */
type Step = { name: 'setup' } | { name: 'list' } | { name: 'address'; full?: boolean } | { name: 'code'; server: Found } | { name: 'scan'; from: Step }

/**
 * Dodawanie serwera: polecenie, które instaluje na nim Meldbota i pokazuje kod QR, a z niego adres i kod.
 * Po samym adresie, już sprawdzonym, trzeba jeszcze podać kod.
 */
export function Connect({ initial }: { initial: List }) {
  const [list, setList] = useState(initial)
  const here = list.servers.find(({ id }) => id === list.current)!
  const [step, setStep] = useState<Step>(initial.setup ? { name: 'setup' } : initial.servers.length > 1 && !initial.add ? { name: 'list' } : { name: 'address' })
  const [address, setAddress] = useState(initial.renew ? here.url : '')
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initial.problem ?? '')

  const start: Step = list.setup ? { name: 'setup' } : { name: 'list' }
  const toStart = { onBack: () => go(start), back: list.setup ? 'Wróć do wyboru' : 'Lista serwerów' }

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

  const check = (text: string, known = '') =>
    run(async () => {
      const server = await checkServer(text)
      const code = server.code || known
      if (server.open || code) return connectTo(server.url, code)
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

  /** Kamera wyłącza się od razu: dane z kodu QR widać w polach, a połączenie sprawdza się przy nich. */
  function scan(text: string) {
    let found
    try {
      found = readQr(text)
    } catch (reason) {
      return setError((reason as Error).message)
    }
    setAddress(found.url)
    setCode(found.code)
    setStep({ name: 'address', full: true })
    void check(found.url, found.code)
  }

  const problem = error && (
    <p className="error" role="alert">
      {error}
    </p>
  )

  const codeField = (
    <Field
      label="Kod dostępu"
      placeholder="Wpisz kod"
      value={code}
      onChange={(event) => setCode(event.target.value)}
      autoCapitalize="off"
      autoComplete="off"
      spellCheck={false}
      autoFocus={step.name === 'code'}
      required
    />
  )

  if (step.name === 'setup') {
    return (
      <Frame>
        <Avatar size={112} plush />
        <h1>Gdzie ma działać Meldbot?</h1>
        <p>Tam będą rozmowy i agenci. Możesz to później zmienić.</p>
        {problem}
        <div className="places">
          <Row disabled={busy} icon="computer" title="Na tym komputerze" note="Działa, gdy aplikacja jest otwarta" trail={<Icon name="chevronRight" />} onPress={() => void run(() => pickServer(list.current))} />
          <Row disabled={busy} icon="server" title="Na VPS" note="Działa cały czas, też na telefonie" trail={<Icon name="chevronRight" />} onPress={() => go({ name: 'address' })} />
        </div>
      </Frame>
    )
  }

  if (step.name === 'list') {
    return (
      <Frame>
        <h1>Serwery</h1>
        <p>Rozmowy i agenci są na serwerze. Każdy serwer ma własne.</p>
        {problem}
        <ul className="servers">
          {list.servers.map(({ id, name, url }) => {
            const local = url.startsWith('app:')
            return (
              <li key={id}>
                <Row
                  disabled={busy}
                  icon={local ? 'computer' : 'server'}
                  title={name}
                  note={local ? 'Działa, gdy aplikacja jest otwarta' : url}
                  trail={id === list.current && <Icon name="check" size={17} label="Otwarty" />}
                  onPress={() => void run(() => pickServer(id))}
                />
                {!local && id !== list.current && (
                  <Round
                    icon="close"
                    label={`Usuń z listy: ${name}`}
                    hint="Usuń z listy"
                    onPress={() => void run(async () => {
                      await removeServer(id)
                      setList(await listServers())
                    })}
                  />
                )}
              </li>
            )
          })}
        </ul>
        <Button icon="add" label="Dodaj serwer" onPress={() => go({ name: 'address' })} />
      </Frame>
    )
  }

  if (step.name === 'address') {
    return (
      <Frame {...toStart}>
        <h1>{step.full ? 'Połącz z serwerem' : 'Dodaj serwer'}</h1>
        {!step.full && (
          <>
            <p>Wklej to polecenie w terminalu swojego serwera z Linuksem. Zainstaluje Meldbota i pokaże kod QR.</p>
            <div className="install">
              <code>{INSTALL}</code>
              <Button kind="soft" size="small" icon={copied ? 'check' : 'copy'} label={copied ? 'Skopiowano' : 'Kopiuj'} onPress={() => void navigator.clipboard.writeText(INSTALL).then(() => setCopied(true), () => {})} />
            </div>
          </>
        )}
        <Button kind="raised" icon="qr" label="Zeskanuj kod QR" disabled={busy} onPress={() => go({ name: 'scan', from: step })} />
        <div className="or">albo wklej link z terminala</div>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void check(address, step.full ? code.trim() : '')
          }}
        >
          <Field
            label={step.full ? 'Adres serwera' : 'Link albo adres serwera'}
            placeholder={step.full ? 'Adres serwera' : 'Link albo adres'}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            required
          />
          {step.full && codeField}
          {problem}
          <Button submit label={busy ? 'Sprawdzam połączenie…' : step.full ? 'Połącz' : 'Dalej'} busy={busy} />
        </form>
      </Frame>
    )
  }

  if (step.name === 'scan') {
    return (
      <Frame onBack={() => go(step.from)}>
        <h1>Zeskanuj kod QR</h1>
        <Scanner
          onText={scan}
          onProblem={(message) => {
            setStep(step.from)
            setError(message)
          }}
        />
        {problem || <p>Pokaż kod kamerze tego komputera.</p>}
      </Frame>
    )
  }

  const { server } = step
  return (
    <Frame onBack={() => go({ name: 'address' })} back="Zmień adres">
      <p className="connected" role="status">
        <Icon name="check" size={15} /> Połączono z {server.name}
      </p>
      <h1>Podaj kod dostępu</h1>
      <Button kind="raised" icon="qr" label="Zeskanuj kod QR" disabled={busy} onPress={() => go({ name: 'scan', from: step })} />
      <div className="or">albo</div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const text = code.trim()
          // Ktoś może wkleić tu cały link spod kodu QR.
          if (/^https?:\/\//i.test(text)) scan(text)
          else void run(() => connectTo(server.url, text))
        }}
      >
        {codeField}
        {problem}
        <Button submit label={busy ? 'Łączę…' : 'Połącz'} busy={busy} />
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

function Frame({ onBack, back = 'Wróć', children }: { onBack?(): void; back?: string; children: ReactNode }) {
  return (
    <div className="connect">
      <div className="titlebar">
        {onBack && (
          <Round icon="back" label={back} onPress={onBack} />
        )}
      </div>
      <main>{children}</main>
    </div>
  )
}
