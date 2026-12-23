import { type CSSProperties, type FormEvent, useState } from 'react'
import { LEAD, useAgent } from '../lib/agents'
import { getStatus, setPassword } from '../lib/api'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Avatar } from './Agents'

/** Zamiast rozmów, dopóki to urządzenie nie ma kodu dostępu do serwera. */
export function Unlock({ onStatus }: { onStatus(status: Status): void }) {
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
      if (status.locked) throw new Error('Ten kod nie pasuje do tego serwera.')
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
        <Avatar size={168} plush />
        <h1>Podaj kod dostępu</h1>
        <p>{connect ? `Serwer ${location.host} czeka na kod.` : 'Kod pokaże połączone już urządzenie: Ustawienia serwera → Połącz urządzenie. Zeskanowany aparatem otworzy Meldbota od razu.'}</p>
        {connect ? (
          <Button className="unlock" label="Połącz" onPress={() => connect('renew')} />
        ) : (
          <form className="unlock" onSubmit={(event) => void submit(event)}>
            <Field name="code" type="password" label="Kod dostępu" placeholder="Kod dostępu" autoComplete="current-password" autoFocus required />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button submit label={busy ? 'Łączę…' : 'Połącz'} busy={busy} />
          </form>
        )}
      </div>
    </main>
  )
}
