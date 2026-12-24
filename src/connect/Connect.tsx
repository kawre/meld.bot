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

type Step = { name: 'setup' } | { name: 'list' } | { name: 'add' } | { name: 'install' } | { name: 'address'; installed?: boolean } | { name: 'code'; server: Found; installed?: boolean } | { name: 'scan'; from: Step }

/**
 * Adding a server: a command that installs Meldbot on it and shows a QR code, which gives the address and code.
 * After an address alone, already checked, the code must still be entered.
 */
export function Connect({ initial }: { initial: List }) {
  const [list, setList] = useState(initial)
  const here = list.servers.find(({ id }) => id === list.current)!
  const [step, setStep] = useState<Step>(initial.setup ? { name: 'setup' } : initial.servers.length > 1 && !initial.add ? { name: 'list' } : { name: 'add' })
  const [address, setAddress] = useState(initial.renew ? here.url : '')
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(fromServer(initial.problem ?? ''))

  const start: Step = list.setup ? { name: 'setup' } : { name: 'add' }
  const toStart = { onBack: () => go(start), back: t('Back to the choice') }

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
      setStep({ name: 'code', server, installed: step.name === 'address' && step.installed })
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
    setStep({ name: 'address', installed: step.name === 'scan' && step.from.name === 'address' && step.from.installed })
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
      placeholder={step.name === 'code' ? t('Enter the code') : t('Access code')}
      value={code}
      onChange={(event) => setCode(event.target.value)}
      autoCapitalize="off"
      autoComplete="off"
      spellCheck={false}
      autoFocus={step.name === 'code'}
      required={step.name === 'code'}
    />
  )

  const codeHelp = (
    <details>
      <summary>{t('Where do I find the code?')}</summary>
      <p>
        {step.name === 'code' && `${t('A connected device shows the QR code and the access code: Server settings → Devices → Connect a device.')} `}
        {t('With no device connected, run this on the server (without Docker: npm run code):')}
        <code>{CODE_COMMAND}</code>
      </p>
    </details>
  )

  if (step.name === 'setup' || step.name === 'add') {
    return (
      <Frame {...(step.name === 'add' ? { onBack: () => go({ name: 'list' }), back: t('Server list') } : {})}>
        {step.name === 'setup' && <Avatar size={80} />}
        <h1>{step.name === 'setup' ? t('Where should Meldbot run?') : t('Add server')}</h1>
        <p>{step.name === 'setup' ? t('Your chats and agents will live there. You can change this later.') : t('Is Meldbot already running on your server?')}</p>
        {problem}
        <div className="places">
          {step.name === 'setup' && (
            <Row disabled={busy} icon="computer" title={t('On this computer')} note={t('Runs while the app is open')} trail={<Icon name="chevronRight" />} onPress={() => void run(() => pickServer(list.current))} />
          )}
          <Row disabled={busy} icon="server" title={t('Install Meldbot on a server')} note={t('Run a command on your Linux server')} trail={<Icon name="chevronRight" />} onPress={() => go({ name: 'install' })} />
          <Row disabled={busy} icon="qr" title={t('Connect to an existing server')} note={t('Meldbot is already running there')} trail={<Icon name="chevronRight" />} onPress={() => go({ name: 'address' })} />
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
        <Button icon="add" label={t('Add server')} onPress={() => go({ name: 'add' })} />
      </Frame>
    )
  }

  if (step.name === 'install') {
    return (
      <Frame {...toStart}>
        <h1>{t('Install Meldbot on a server')}</h1>
        <p>{t('Paste this command in the terminal of your Linux server. It installs Meldbot and shows a QR code.')}</p>
        <div className="install">
          <code tabIndex={0}>
            {INSTALL.split(/(\s+)/).map((token, index) => {
              if (token.startsWith('https://')) return <span key={index} className="url">{token}</span>
              if (token.startsWith('-')) return <span key={index} className="flag">{token}</span>
              if (token === '|') return <span key={index} className="pipe">{token}</span>
              return token
            })}
          </code>
          <Button kind="soft" size="small" icon={copied ? 'check' : 'copy'} label={copied ? t('Copied') : t('Copy')} onPress={() => void navigator.clipboard.writeText(INSTALL).then(() => setCopied(true), () => {})} />
        </div>
        <p>{t('Once the QR code appears, continue to connect this computer.')}</p>
        <Button label={t('Continue to connection')} onPress={() => go({ name: 'address', installed: true })} />
      </Frame>
    )
  }

  if (step.name === 'address') {
    const back = step.installed ? { onBack: () => go({ name: 'install' }), back: t('Install Meldbot on a server') } : toStart
    return (
      <Frame {...back}>
        <h1>{t('Connect to a server')}</h1>
        {!step.installed && <p>{t('In Meldbot, open Server settings and choose Connect a device.')}</p>}
        <Button kind="raised" icon="qr" label={t('Scan the QR code')} disabled={busy} onPress={() => go({ name: 'scan', from: step })} />
        <div className="or">{t('or enter the details manually')}</div>
        <form
          className="server-address"
          onSubmit={(event) => {
            event.preventDefault()
            void check(address, code.trim())
          }}
        >
          <Field
            label={t('Server URL')}
            placeholder={t('Server URL')}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            required
          />
          {codeField}
          {!step.installed && codeHelp}
          {problem}
          <Button submit label={busy ? t('Checking the connection…') : t('Connect')} busy={busy} />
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
    <Frame onBack={() => go({ name: 'address', installed: step.installed })} back={t('Change address')}>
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
      {codeHelp}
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
