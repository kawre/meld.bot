import { Monitor, Moon, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getProviderDetails, getStatus, saveSettings, setPassword } from '../lib/api'
import type { Provider, ProviderDetails, Status, Theme } from '../types'

type Props = {
  status: Status | null
  theme: Theme
  onTheme(theme: Theme): void
  onStatus(status: Status): void
  /** Otwiera ekran powitalny z kontami. */
  onAccounts(): void
  onClose(): void
}

const themes = [
  { value: 'system', label: 'Systemowy', Icon: Monitor },
  { value: 'light', label: 'Jasny', Icon: Sun },
  { value: 'dark', label: 'Ciemny', Icon: Moon },
] as const

export function Settings({ status, theme, onTheme, onStatus, onAccounts, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [chosen, setChosen] = useState('')
  const [details, setDetails] = useState<Record<string, ProviderDetails | Error>>({})
  const provider = status?.providers.find(({ id }) => id === (chosen || status.provider))
  const loaded = provider && details[provider.id]
  const waiting = status?.editable && provider?.dynamic && (!loaded || loaded instanceof Error)
  const hasForm = status?.editable || status?.locked

  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    // Domyślnie fokus dostałby przycisk zamykania.
    const target = element.querySelector<HTMLElement>('input:required') ?? element
    target.focus()
  }, [])

  const dynamicId = status?.editable && provider?.dynamic ? provider.id : ''
  useEffect(() => {
    if (!dynamicId) return
    const put = (value: ProviderDetails | Error) => setDetails((all) => ({ ...all, [dynamicId]: value }))
    getProviderDetails(dynamicId).then(put, put)
  }, [dynamicId])

  async function submit(form: FormData) {
    const field = (name: string) => String(form.get(name) ?? '')
    setSaving(true)
    setError('')
    try {
      if (status?.editable && provider) {
        const values = Object.fromEntries(provider.fields.map(({ name }) => [name, field(name)]))
        onStatus(await saveSettings(provider.id, values))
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

        {status?.editable && status.providers.length > 1 && (
          <div className="themes" role="group" aria-label="Dostawca">
            {status.providers.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={id === provider?.id} onClick={() => setChosen(id)}>
                {label}
              </button>
            ))}
          </div>
        )}

        {status?.editable && provider && <ProviderForm key={provider.id} provider={provider} details={loaded} />}

        {status && !hasForm && provider && <p>{summary(status.ready, provider)}</p>}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {hasForm && (
          <button className="primary" disabled={saving || waiting}>
            {status.locked ? 'Odblokuj' : 'Zapisz'}
          </button>
        )}
        {status?.editable && (
          <button type="button" className="quiet" onClick={onAccounts}>
            Zobacz wszystkie konta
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

function ProviderForm({ provider, details }: { provider: Provider; details?: ProviderDetails | Error }) {
  if (details instanceof Error) {
    return (
      <p className="error" role="alert">
        {details.message}
      </p>
    )
  }
  if (provider.dynamic && !details) return <p role="status">Łączę z {provider.label}…</p>
  return (
    <>
      {provider.fields.map(({ name, label, type, required, placeholder, filled, value }) => {
        const choice = details?.fields[name]
        return (
          <label key={name}>
            {label}
            {type === 'select' ? (
              <select name={name} defaultValue={choice?.options.some((option) => option.value === value) ? value : choice?.value}>
                {choice?.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={name}
                type={type === 'secret' ? 'password' : type}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                defaultValue={value}
                placeholder={type === 'secret' && filled ? 'Zapisany. Wpisz nowy, aby zmienić' : placeholder}
                required={required && !filled}
              />
            )}
          </label>
        )
      })}
      <p>
        {details?.plan && `Połączono: ${details.plan}.`} {provider.note}{' '}
        {provider.link && (
          <a href={provider.link.url} target="_blank" rel="noreferrer">
            {provider.link.label}
          </a>
        )}
      </p>
    </>
  )
}

/** Opis połączenia, gdy ustawienia trzyma serwer. */
function summary(ready: boolean, { label, fields }: Provider) {
  if (!ready) {
    const missing = fields.filter(({ required, filled }) => required && !filled).map(({ env }) => env)
    return `Dodaj ${missing.join(', ')} do pliku .env na serwerze i uruchom go ponownie.`
  }
  const model = fields.find(({ name }) => name === 'model')?.value
  return `Połączono: ${model || label}. Model zmienisz na serwerze, w pliku .env.`
}
