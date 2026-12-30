import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react'
import { readQr } from '../../core/link.js'
import { Avatar } from '../components/Agents'
import { fromServer, t } from '../i18n'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'
import { useAddressCheck } from '../lib/useAddressCheck'
import { Command } from '../components/Command'
import { NoDevices } from '../components/NoDevices'
import { Scanner } from './Scanner'
import { checkServer, connectTo, type Found, INSTALL, labelServer, type List, listServers, pickServer, removeServer, type Server } from './servers'

type Step = { name: 'setup' } | { name: 'list' } | { name: 'add' } | { name: 'install' } | { name: 'address'; installed?: boolean } | { name: 'code'; server: Found; installed?: boolean } | { name: 'scan'; from: Step }

const isLocal = ({ url }: Server) => url.startsWith('app:')
const ownName = (server: Server) => (isLocal(server) ? t('This computer') : server.name)
const titleOf = (server: Server) => server.label ?? ownName(server)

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
  const [busy, setBusy] = useState(false)
  const [managed, setManaged] = useState<{ server: Server; action: 'rename' | 'remove' } | null>(null)
  const [error, setError] = useState(fromServer(initial.problem ?? ''))

  const target = useAddressCheck(address, step.name === 'address' && !busy, checkServer, (server) => server.code && setCode(server.code))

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
      disabled={step.name === 'address' && !target.server}
      required={step.name === 'code' || (target.server !== undefined && !target.server.open)}
    />
  )

  if (step.name === 'setup' || step.name === 'add') {
    return (
      <Frame {...(step.name === 'add' ? { onBack: () => go({ name: 'list' }), back: t('Server list') } : {})}>
        {step.name === 'setup' && <Avatar size={80} />}
        <h1>{step.name === 'setup' ? t('Where should Meldbot run?') : t('Add server')}</h1>
        <p>{step.name === 'setup' ? t('Your chats and memory will live there. You can change this later.') : t('Is Meldbot already running on your server?')}</p>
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
    const manage = (server: Server, action: 'rename' | 'remove') => {
      setError('')
      setManaged({ server, action })
    }
    /** Closes the window only after the list has changed. */
    const change = (job: () => Promise<unknown>, close: () => void) =>
      run(async () => {
        await job()
        setList(await listServers())
        close()
      })
    const dialog = { problem, busy, onClose: () => { setManaged(null); setError('') } }
    return (
      <Frame>
        <h1>{t('Servers')}</h1>
        <p>{t('Chats and memory are on the server. Each server has its own.')}</p>
        {!managed && problem}
        <ul className="servers">
          {list.servers.map((server) => {
            const { id, url } = server
            const local = isLocal(server)
            const name = titleOf(server)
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
                <Round icon="rename" label={t('Rename: {name}', { name })} hint={t('Rename')} onPress={() => manage(server, 'rename')} />
                {!local && (
                  <Round icon="remove" label={t('Remove from the list: {name}', { name })} hint={t('Remove from the list')} onPress={() => manage(server, 'remove')} />
                )}
              </li>
            )
          })}
        </ul>
        <Button icon="add" label={t('Add server')} onPress={() => go({ name: 'add' })} />
        {managed?.action === 'rename' && (
          <RenameServer {...dialog} server={managed.server} onSave={(name, close) => void change(() => labelServer(managed.server.id, name), close)} />
        )}
        {managed?.action === 'remove' && (
          <RemoveServer {...dialog} server={managed.server} open={managed.server.id === list.current} onRemove={(close) => void change(() => removeServer(managed.server.id), close)} />
        )}
      </Frame>
    )
  }

  if (step.name === 'install') {
    return (
      <Frame {...toStart}>
        <h1>{t('Install Meldbot on a server')}</h1>
        <p>{t('Paste this command in the terminal of your Linux server. It installs Meldbot and shows a QR code.')}</p>
        <Command text={INSTALL} />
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
            const text = code.trim()
            if (!target.server) target.retry()
            else if (/^https?:\/\//i.test(text)) scan(text)
            else void run(() => connectTo(target.server!.url, text))
          }}
        >
          <Field
            label={t('Server URL')}
            placeholder={t('Server URL')}
            value={address}
            onChange={(event) => {
              setAddress(event.target.value)
              setCode('')
              setError('')
            }}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            required
          />
          {codeField}
          {problem || (target.error && (
            <p className="error" role="alert">
              {target.error}
            </p>
          ))}
          {!error && !busy && (target.checking || target.server) && (
            <p className="connected" role="status">
              {target.server ? <Icon name="check" size={15} /> : <Spinner />}
              {target.server ? t('Server found: {name}', { name: target.server.name }) : t('Checking the connection…')}
            </p>
          )}
          <Button submit label={busy ? t('Connecting…') : target.error ? t('Try again') : t('Connect')} disabled={target.checking} busy={busy} />
        </form>
        {!step.installed && <NoDevices />}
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
      <p>{t('In Meldbot, open Server settings and choose Connect a device.')}</p>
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
      <NoDevices />
    </Frame>
  )
}

type DialogProps = { server: Server; problem: ReactNode; busy: boolean; onClose(): void }

/** Closes the window around the element, so focus goes back to where it was. */
const closeAround = (element: HTMLElement | null) => element?.closest('dialog')?.close()

function RenameServer({ server, problem, busy, onClose, onSave }: DialogProps & { onSave(name: string, close: () => void): void }) {
  const form = useRef<HTMLFormElement>(null)
  return (
    <Sheet compact title={t('Rename server')} onClose={onClose}>
      <form
        ref={form}
        className="ui-sheet-form"
        onSubmit={(event) => {
          event.preventDefault()
          onSave(String(new FormData(event.currentTarget).get('name')), () => closeAround(form.current))
        }}
      >
        <div className="ui-sheet-content">
          <Field above name="name" label={t('Server name')} defaultValue={titleOf(server)} placeholder={ownName(server)} maxLength={60} autoComplete="off" data-autofocus onFocus={(event) => event.target.select()} />
          <p>{t('Only this app shows this name. Leave the field empty to bring back the original one.')}</p>
          {problem}
        </div>
        <div className="ui-sheet-actions">
          <Button kind="soft" label={t('Cancel')} onPress={() => closeAround(form.current)} />
          <Button submit label={t('Save')} busy={busy} />
        </div>
      </form>
    </Sheet>
  )
}

function RemoveServer({ server, open, problem, busy, onClose, onRemove }: DialogProps & { open: boolean; onRemove(close: () => void): void }) {
  const content = useRef<HTMLDivElement>(null)
  const close = () => closeAround(content.current)
  return (
    <Sheet compact title={t('Remove the server from the list?')} onClose={onClose}>
      <div className="ui-sheet-content" ref={content}>
        <strong>{titleOf(server)}</strong>
        <p>{t('The access code and messages that have not been sent yet will be removed from this computer. The chats will stay on the server.')}</p>
        {open && <p>{t('This server is open now. Meldbot will switch to this computer.')}</p>}
        {problem}
      </div>
      <div className="ui-sheet-actions">
        <Button kind="soft" label={t('Cancel')} data-autofocus onPress={close} />
        <Button kind="soft" danger label={t('Remove')} busy={busy} onPress={() => onRemove(close)} />
      </div>
    </Sheet>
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
