import { type FormEvent, useState } from 'react'
import { getStatus, setPassword } from '../lib/api'
import type { Status } from '../types'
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
    <main className="onboarding">
      <div className="onboarding-column">
        <Avatar size={168} plush />
        <h1>Podaj kod dostępu</h1>
        <p>{connect ? `Serwer ${location.host} czeka na kod.` : 'Kod pokaże połączone już urządzenie: Ustawienia serwera → Połącz urządzenie. Zeskanowany aparatem otworzy Meldbota od razu.'}</p>
        {connect ? (
          <button className="primary unlock" onClick={() => connect('renew')}>
            Połącz
          </button>
        ) : (
          <form className="unlock" onSubmit={(event) => void submit(event)}>
            <input name="code" type="password" aria-label="Kod dostępu" placeholder="Kod dostępu" autoComplete="current-password" autoFocus required />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              {busy ? 'Łączę…' : 'Połącz'}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
