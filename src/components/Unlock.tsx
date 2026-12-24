import { type CSSProperties, type FormEvent, useState } from 'react'
import { t } from '../i18n'
import { LEAD, useAgent } from '../lib/agents'
import { getStatus, setPassword } from '../lib/api'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Avatar } from './Agents'
import { NoDevices } from './NoDevices'

/** Shown instead of chats until this device has the server's access code. */
export function Unlock({ onStatus, blocked }: { onStatus(status: Status): void; blocked?: boolean }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const connect = window.desktop?.openServers

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = String(new FormData(event.currentTarget).get('code')).trim()
    setBusy(true)
    setError('')
    try {
      setPassword(code)
      const status = await getStatus()
      if (status.blocked) throw new Error(t('This device is blocked on this server.'))
      if (status.locked) throw new Error(t('This code does not match this server.'))
      onStatus(status)
    } catch (reason) {
      setPassword('')
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="onboarding" style={{ '--tint': useAgent(LEAD).color } as CSSProperties}>
      <div className="onboarding-column">
        <Avatar size={112} />
        <h1>{blocked ? t('This device is blocked on this server.') : t('Enter the access code')}</h1>
        {!blocked && <p>{connect ? t('The server {host} is waiting for a code.', { host: location.host }) : t('A connected device shows the code: Server settings → Connect a device. Scanned with a camera, it opens Meldbot right away.')}</p>}
        {connect && <Button className="unlock" label={blocked ? t('Change server') : t('Connect')} onPress={() => connect(blocked ? undefined : 'renew')} />}
        {!blocked && !connect && (
          <form className="unlock" onSubmit={(event) => void submit(event)}>
            <Field name="code" type="password" label={t('Access code')} placeholder={t('Access code')} autoComplete="current-password" autoFocus required />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button submit label={busy ? t('Connecting…') : t('Connect')} busy={busy} />
          </form>
        )}
        {!blocked && !connect && <NoDevices />}
      </div>
    </main>
  )
}
