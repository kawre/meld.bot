import { ChevronRight, Monitor, Moon, Plus, Server, Sun } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useAgents } from '../lib/agents'
import { getStatus, saveSettings, setPassword } from '../lib/api'
import type { Provider, Status, Theme } from '../types'
import { Modal } from './Modal'
import { Avatar } from './Agents'

type Props = {
  status: Status | null
  /** Czy serwer teraz odpowiada. */
  online: boolean
  theme: Theme
  onTheme(theme: Theme): void
  onStatus(status: Status): void
  /** Otwiera ekran powitalny z kontami. */
  onAccounts(): void
  /** Bez agenta: nowy. */
  onAgent(id?: string): void
  onClose(): void
}

const themes = [
  { value: 'system', label: 'Systemowy', Icon: Monitor },
  { value: 'light', label: 'Jasny', Icon: Sun },
  { value: 'dark', label: 'Ciemny', Icon: Moon },
] as const

export function Settings({ status, online, theme, onTheme, onStatus, onAccounts, onAgent, onClose }: Props) {
  const agents = useAgents()
  const provider = status?.providers.find(({ id }) => id === status.provider)
  // Wersja z chwili otwarcia okna: późniejsza zmiana na innym urządzeniu nie zostanie po cichu nadpisana.
  const [seen, setSeen] = useState(status?.rev)
  if (seen === undefined && status) setSeen(status.rev)

  if (status?.locked) {
    return (
      <Modal title="Odblokuj Meldbota" onClose={onClose}>
        <SaveForm
          action="Odblokuj"
          onSave={async (field) => {
            setPassword(field('password'))
            const next = await getStatus()
            if (next.locked) {
              setPassword('')
              throw new Error('Hasło jest nieprawidłowe.')
            }
            onStatus(next)
            onClose()
          }}
        >
          <label>
            Hasło dostępu
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
        </SaveForm>
      </Modal>
    )
  }

  return (
    <Modal title="Ustawienia" onClose={onClose}>
      <div className="modal-content">
        <div className="themes" role="group" aria-label="Motyw">
          {themes.map(({ value, label, Icon }) => (
            <button key={value} type="button" aria-pressed={theme === value} onClick={() => onTheme(value)}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        {!online && <p>Brak połączenia z serwerem. Zapisane rozmowy są nadal dostępne.</p>}

        {status?.editable && (
          <>
            <ul className="roster" aria-label="Agenci">
              {Object.entries(agents).map(([id, { name, role }]) => {
                const job = status.agents[id]
                if (!job) return null
                return (
                  <li key={id}>
                    <button type="button" aria-label={`Edytuj: ${name}`} onClick={() => onAgent(id)}>
                      <Avatar agent={id} size={34} />
                      <span className="roster-name">
                        <strong>{name}</strong>
                        <small>{role}</small>
                      </span>
                      {!job.ready && <span className="roster-model">Brak konta</span>}
                      <ChevronRight size={15} />
                    </button>
                  </li>
                )
              })}
              <li>
                <button type="button" onClick={() => onAgent()}>
                  <span className="roster-new">
                    <Plus size={17} />
                  </span>
                  <strong>Nowy agent</strong>
                </button>
              </li>
            </ul>
            <p>Odpowiedzi zużywają limity wybranych kont. Meld Bot korzysta też z kont agentów, którym zleca pracę.</p>
            {status.providers
              .filter(({ login }) => !login)
              .map((item) => (
                <KeyForm
                  key={item.id}
                  provider={item}
                  used={Object.values(status.agents).some((agent) => agent.provider === item.id)}
                  onSave={async (values) => {
                    onStatus(await saveSettings(item.id, values, seen!))
                    onClose()
                  }}
                />
              ))}
          </>
        )}

        {status && !status.editable && provider && <p>{summary(status.ready, provider)}</p>}
      </div>
      {(status?.editable || status?.protected || window.desktop?.openServers) && (
        <div className="modal-actions">
          {window.desktop?.openServers && (
            <button type="button" className="quiet" onClick={window.desktop.openServers}>
              <Server size={15} /> Zmień serwer
            </button>
          )}
          {status?.editable && status.providers.some(({ login }) => login) && (
            <button type="button" className="quiet" onClick={onAccounts}>
              Zobacz wszystkie konta
            </button>
          )}
          {status?.protected && (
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
        </div>
      )}
    </Modal>
  )
}

type SaveFormProps = {
  action: string
  children: ReactNode
  /** Formularz wewnątrz treści okna, z przyciskiem zaraz pod polami. */
  inline?: boolean
  /** Dodatkowy przycisk na dole okna. */
  extra?: ReactNode
  onSave(field: (name: string) => string): Promise<void>
}

export function SaveForm({ action, children, inline, extra, onSave }: SaveFormProps) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(form: FormData) {
    setSaving(true)
    setError('')
    try {
      await onSave((name) => String(form.get(name) ?? ''))
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className={inline ? undefined : 'modal-form'}
      onSubmit={(event) => {
        event.preventDefault()
        void submit(new FormData(event.currentTarget))
      }}
    >
      {inline ? children : <div className="modal-content">{children}</div>}
      <div className={inline ? 'inline-actions' : 'modal-actions'}>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={saving}>
          {action}
        </button>
        {extra}
      </div>
    </form>
  )
}

type KeyFormProps = { provider: Provider; used: boolean; onSave(values: Record<string, string>): Promise<void> }

function KeyForm({ provider, used, onSave }: KeyFormProps) {
  const { label, note, link, fields } = provider
  // Późniejsza zmiana stanu nie powinna zwijać formularza podczas pisania.
  const [open] = useState(used)
  return (
    <details open={open}>
      <summary>
        <ChevronRight size={15} /> {label} na klucz API
      </summary>
      <SaveForm inline action="Zapisz" onSave={(field) => onSave(Object.fromEntries(fields.map(({ name }) => [name, field(name)])))}>
        {fields.map(({ name, label, type, required, placeholder, filled, value }) => (
          <label key={name}>
            {label}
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
          </label>
        ))}
        <p>
          {note}{' '}
          {link && (
            <a href={link.url} target="_blank" rel="noreferrer">
              {link.label}
            </a>
          )}
        </p>
      </SaveForm>
    </details>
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
