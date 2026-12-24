import { type ReactNode, useEffect, useEffectEvent, useState } from 'react'
import { readQr } from '../../core/link.js'
import { Avatar } from '../components/Agents'
import { fromServer, t } from '../i18n'
import { CODE_COMMAND } from '../lib/server'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { Scanner } from './Scanner'
import { checkServer, connectTo, type Found, INSTALL, type List, listServers, pickServer, removeServer } from './servers'

/** `full`: next to the address there is also a code field, because both came from the QR code. */
type Step = { name: 'setup' } | { name: 'list' } | { name: 'address'; full?: boolean } | { name: 'code'; server: Found } | { name: 'scan'; from: Step }

/**
 * Adding a server: a command that installs Meldbot on it and shows a QR code, which gives the address and code.
 * After an address alone, already checked, the code must still be entered.
 */
export function Connect({ initial }: { initial: List }) {
  const [list, setList] = useState(initial)
  const here = list.servers.find(({ id }) => id === list.current)!
  const [step, setStep] = useState<Step>(initial.setup ? { name: 'setup' } : initial.servers.length > 1 && !initial.add ? { name: 'list' } : { name: 'address' })
  const [address, setAddress] = useState(initial.renew ? here.url : '')
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(fromServer(initial.problem ?? ''))

  const start: Step = list.setup ? { name: 'setup' } : { name: 'list' }
  const toStart = { onBack: () => go(start), back: list.setup ? t('Back to the choice') : t('Server list') }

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

  // The server rejected the saved code: ask for a new one right away.
  const renew = useEffectEvent(() => {
    setStep({ name: 'address' })
    void check(here.url)
  })
  useEffect(() => {
    if (initial.renew) renew()
  }, [initial])

  /** The camera turns off right away: the data from the QR code shows in the fields, and the connection is checked there. */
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
      label={t('Access code')}
      placeholder={t('Enter the code')}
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
        <Avatar size={80} />
        <h1>{t('Where should Meldbot run?')}</h1>
        <p>{t('Your chats and agents will live there. You can change this later.')}</p>
        {problem}
        <div className="places">
          <Row disabled={busy} icon="computer" title={t('On this computer')} note={t('Runs while the app is open')} trail={<Icon name="chevronRight" />} onPress={() => void run(() => pickServer(list.current))} />
          <Row disabled={busy} icon="server" title={t('On a VPS')} note={t('Runs all the time, on the phone too')} trail={<Icon name="chevronRight" />} onPress={() => go({ name: 'address' })} />
        </div>
      </Frame>
    )
  }

  if (step.name === 'list') {
    return (
      <Frame>
        <h1>{t('Servers')}</h1>
        <p>{t('Chats and agents are on the server. Each server has its own.')}</p>
        {problem}
        <ul className="servers">
          {list.servers.map(({ id, name: own, url }) => {
            const local = url.startsWith('app:')
            const name = local ? t('This computer') : own
            return (
              <li key={id}>
                <Row
                  disabled={busy}
                  icon={local ? 'computer' : 'server'}
                  title={name}
                  note={local ? t('Runs while the app is open') : url}
                  trail={id === list.current && <Icon name="check" size={17} label={t('Open now')} />}
                  onPress={() => void run(() => pickServer(id))}
                />
                {!local && id !== list.current && (
                  <Round
                    icon="close"
                    label={t('Remove from the list: {name}', { name })}
                    hint={t('Remove from the list')}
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
        <Button icon="add" label={t('Add server')} onPress={() => go({ name: 'address' })} />
      </Frame>
    )
  }

  if (step.name === 'address') {
    return (
      <Frame {...toStart}>
        <h1>{step.full ? t('Connect to a server') : t('Add server')}</h1>
        {!step.full && (
          <>
            <p>{t('Paste this command in the terminal of your Linux server. It installs Meldbot and shows a QR code.')}</p>
            <div className="install">
              <code>{INSTALL}</code>
              <Button kind="soft" size="small" icon={copied ? 'check' : 'copy'} label={copied ? t('Copied') : t('Copy')} onPress={() => void navigator.clipboard.writeText(INSTALL).then(() => setCopied(true), () => {})} />
            </div>
          </>
        )}
        <Button kind="raised" icon="qr" label={t('Scan the QR code')} disabled={busy} onPress={() => go({ name: 'scan', from: step })} />
        <div className="or">{t('or paste the link from the terminal')}</div>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void check(address, step.full ? code.trim() : '')
          }}
        >
          <Field
            label={step.full ? t('Server address') : t('Link or server address')}
            placeholder={step.full ? t('Server address') : t('Link or address')}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            required
          />
          {step.full && codeField}
          {problem}
          <Button submit label={busy ? t('Checking the connection…') : step.full ? t('Connect') : t('Forward')} busy={busy} />
        </form>
      </Frame>
    )
  }

  if (step.name === 'scan') {
    return (
      <Frame onBack={() => go(step.from)}>
        <h1>{t('Scan the QR code')}</h1>
        <Scanner
          onText={scan}
          onProblem={(message) => {
            setStep(step.from)
            setError(message)
          }}
        />
        {problem || <p>{t("Show the code to this computer's camera.")}</p>}
      </Frame>
    )
  }

  const { server } = step
  return (
    <Frame onBack={() => go({ name: 'address' })} back={t('Change address')}>
      <p className="connected" role="status">
        <Icon name="check" size={15} /> {t('Connected to {name}', { name: server.name })}
      </p>
      <h1>{t('Enter the access code')}</h1>
      <Button kind="raised" icon="qr" label={t('Scan the QR code')} disabled={busy} onPress={() => go({ name: 'scan', from: step })} />
      <div className="or">{t('or')}</div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const text = code.trim()
          // Someone may paste the whole link behind the QR code here.
          if (/^https?:\/\//i.test(text)) scan(text)
          else void run(() => connectTo(server.url, text))
        }}
      >
        {codeField}
        {problem}
        <Button submit label={busy ? t('Connecting…') : t('Connect')} busy={busy} />
      </form>
      <details>
        <summary>{t('Where do I find the code?')}</summary>
        <p>
          {t('A connected device shows the QR code and the access code: Server settings → Devices → Connect a device.')} {t('With no device connected, run this on the server (without Docker: npm run code):')} <code>{CODE_COMMAND}</code>
        </p>
      </details>
    </Frame>
  )
}

function Frame({ onBack, back = t('Back to the previous step'), children }: { onBack?(): void; back?: string; children: ReactNode }) {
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
