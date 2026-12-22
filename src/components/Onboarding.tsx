import { ArrowUpRight, Check, Copy, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ApiError, getProviderDetails, saveSettings } from '../lib/api'
import type { Provider, ProviderDetails, Status } from '../types'
import { Avatar } from './Agents'

type Props = {
  status: Status | null
  onStatus(status: Status): void
  /** Połączono albo pominięto. */
  onDone(provider?: Provider): void
  /** Dostawcy na klucz konfiguruje się w ustawieniach. */
  onKey(): void
}

/** Ekran powitalny: wybór subskrypcji, z której korzysta Meld Bot. */
export function Onboarding({ status, onStatus, onDone, onKey }: Props) {
  const [wink, setWink] = useState(false)
  const accounts = status?.providers.filter(({ login }) => login) ?? []

  return (
    <main className="onboarding">
      <div className="onboarding-column">
        <Avatar size={168} plush wink={wink} />
        <h1>Cześć, jestem Meld Bot</h1>
        <p>Podłącz subskrypcję, którą już masz. Hasła i logowanie zostają w programie dostawcy.</p>
        <ul className="accounts" aria-label="Subskrypcje">
          {accounts.map((provider) => (
            <Account
              key={provider.id}
              provider={provider}
              current={Boolean(status?.ready) && status?.provider === provider.id}
              onPick={async (values) => {
                const next = await saveSettings(provider.id, values)
                setWink(true)
                // Chwila na mrugnięcie, zanim ekran zniknie.
                setTimeout(() => {
                  onStatus(next)
                  onDone(provider)
                }, 550)
              }}
            />
          ))}
        </ul>
        <div className="onboarding-more">
          <button onClick={onKey}>Mam klucz API Groka</button>
          <button onClick={() => onDone()}>Pomiń na razie</button>
        </div>
      </div>
    </main>
  )
}

type AccountProps = { provider: Provider; current: boolean; onPick(values: Record<string, string>): Promise<void> }

function Account({ provider, current, onPick }: AccountProps) {
  const [details, setDetails] = useState<ProviderDetails | ApiError | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let gone = false
    const put = (value: ProviderDetails | ApiError) => !gone && setDetails(value)
    getProviderDetails(provider.id).then(put, put)
    return () => {
      gone = true
    }
  }, [provider.id, attempt])

  const again = () => {
    setDetails(null)
    setAttempt((count) => count + 1)
  }

  async function pick(ready: ProviderDetails) {
    setPicked(true)
    setError('')
    // Zostawiamy model wybrany wcześniej, a w nowym koncie bierzemy domyślny.
    const values = provider.fields.map(({ name, value }) => {
      const choice = ready.fields[name]
      return [name, choice?.options.some((option) => option.value === value) ? value : (choice?.value ?? value)]
    })
    try {
      await onPick(Object.fromEntries(values))
    } catch (reason) {
      setPicked(false)
      setError((reason as Error).message)
    }
  }

  const failed = details instanceof Error ? details : null
  const ready = failed ? null : (details as ProviderDetails | null)
  const state = ready ? 'ready' : failed ? 'off' : 'checking'
  const caption = ready
    ? `Połączono${ready.plan ? ` · ${ready.plan}` : ''}`
    : !failed
      ? 'Sprawdzam…'
      : failed.code === 'missing'
        ? `Brak programu ${provider.via}`
        : failed.code === 'setup'
          ? 'Trzeba się zalogować'
          : 'Nie udało się połączyć'

  return (
    <li data-state={state}>
      <div className="account">
        <div>
          <strong>{provider.label}</strong> <span>przez {provider.via}</span>
          <small role="status">{caption}</small>
        </div>
        {ready && (
          <button className="account-pick" aria-label={`Użyj ${provider.label}`} disabled={picked} onClick={() => void pick(ready)}>
            {picked || current ? <Check size={15} /> : null}
            {picked ? 'Gotowe' : current ? 'Używasz' : 'Użyj'}
          </button>
        )}
        {failed && (
          <button className="icon" aria-label={`Sprawdź ponownie: ${provider.label}`} title="Sprawdź ponownie" onClick={again}>
            <RotateCw size={15} />
          </button>
        )}
      </div>
      {failed && (
        <div className="account-help">
          {failed.code === 'missing' ? (
            <a href={provider.install} target="_blank" rel="noreferrer">
              Zainstaluj {provider.via} <ArrowUpRight size={14} />
            </a>
          ) : failed.code === 'setup' ? (
            <>
              Uruchom w terminalu: <Command text={provider.login!} />
            </>
          ) : (
            failed.message
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </li>
  )
}

function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className="command"
      aria-label={`Kopiuj polecenie ${text}`}
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
    >
      <code>{text}</code>
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  )
}
