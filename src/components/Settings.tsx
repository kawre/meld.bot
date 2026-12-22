import { Monitor, Moon, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getStatus, saveSettings, setPassword } from '../lib/api'
import type { Status, Theme } from '../types'

type Props = {
  status: Status | null
  theme: Theme
  onTheme(theme: Theme): void
  onStatus(status: Status): void
  onClose(): void
}

const themes = [
  { value: 'system', label: 'Systemowy', Icon: Monitor },
  { value: 'light', label: 'Jasny', Icon: Sun },
  { value: 'dark', label: 'Ciemny', Icon: Moon },
] as const

export function Settings({ status, theme, onTheme, onStatus, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const hasForm = status?.editable || status?.locked

  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    // Domyślnie fokus dostałby przycisk zamykania.
    const target = element.querySelector<HTMLElement>('input:required') ?? element
    target.focus()
  }, [])

  async function submit(form: FormData) {
    const field = (name: string) => String(form.get(name) ?? '')
    setSaving(true)
    setError('')
    try {
      if (status?.editable) {
        onStatus(await saveSettings({ apiKey: field('apiKey'), baseUrl: field('baseUrl'), model: field('model') }))
      } else {
        setPassword(field('password'))
        const next = await getStatus()
        if (next.locked) {
          setPassword('')
          return setError('Hasło jest nieprawidłowe.')
        }
        onStatus(next)
      }
      onClose()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="settings"
      tabIndex={-1}
      aria-labelledby="settings-title"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (hasForm) void submit(new FormData(event.currentTarget))
        }}
      >
        <header>
          <h2 id="settings-title">{status?.locked ? 'Odblokuj Meldbota' : 'Ustawienia'}</h2>
          <button type="button" className="icon" aria-label="Zamknij" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        {!status?.locked && (
          <div className="themes" role="group" aria-label="Motyw">
            {themes.map(({ value, label, Icon }) => (
              <button key={value} type="button" aria-pressed={theme === value} onClick={() => onTheme(value)}>
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>
        )}

        {!status && <p>Brak połączenia z serwerem. Zapisane rozmowy są nadal dostępne.</p>}

        {status?.locked && (
          <label>
            Hasło dostępu
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
        )}

        {status?.editable && (
          <>
            <label>
              Klucz API
              <input
                name="apiKey"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={status.ready ? 'Zapisany. Wpisz nowy, aby zmienić' : 'xai-…'}
                required={!status.ready}
              />
            </label>
            <label>
              Nazwa modelu
              <input name="model" defaultValue={status.model} spellCheck={false} autoCapitalize="off" />
            </label>
            <label>
              Adres API
              <input name="baseUrl" type="url" defaultValue={status.baseUrl} spellCheck={false} />
            </label>
            <p>
              Klucz utworzysz na{' '}
              <a href="https://console.x.ai" target="_blank" rel="noreferrer">
                console.x.ai
              </a>
              . Jest szyfrowany na tym komputerze.
            </p>
          </>
        )}

        {status && !hasForm && (
          <p>
            {status.ready
              ? `Połączono: ${status.model}. Model zmienisz na serwerze, w pliku .env.`
              : 'Dodaj XAI_API_KEY do pliku .env na serwerze i uruchom go ponownie.'}
          </p>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {hasForm && (
          <button className="primary" disabled={saving}>
            {status.locked ? 'Odblokuj' : 'Zapisz'}
          </button>
        )}
        {status?.protected && !status.locked && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              setPassword('')
              onStatus({ ...status, ready: false, locked: true })
              onClose()
            }}
          >
            Zablokuj na tym urządzeniu
          </button>
        )}
      </form>
    </dialog>
  )
}
