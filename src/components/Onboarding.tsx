import { ArrowUpRight, Check, Copy, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { saveTeam } from '../lib/api'
import { type Account, problemOf, useAccounts } from '../lib/useAccounts'
import type { Assignment, Status } from '../types'
import { Avatar } from './Agents'
import { ModelIcon } from './ModelIcon'

type Props = {
  status: Status | null
  onStatus(status: Status): void
  onDone(): void
  /** Dostawcy na klucz konfiguruje się w ustawieniach. */
  onKey(): void
}

/** Ekran powitalny: podłączanie kont. */
export function Onboarding({ status, onStatus, onDone, onKey }: Props) {
  const { accounts, check } = useAccounts(status)
  const [error, setError] = useState('')
  const connected = accounts.filter(({ details }) => details)

  /** Rozdziela po kolei podłączone konta między agentów, którym nikt jeszcze nic nie wybrał. */
  async function next() {
    const free = Object.keys(status!.agents).filter((id) => !status!.agents[id].assigned)
    const team = free.map((id, index): [string, Assignment] => {
      const { provider, details } = connected[index % connected.length]
      return [id, { provider: provider.id, model: details!.fields.model?.value ?? '', rev: status!.agents[id].rev }]
    })
    setError('')
    try {
      if (team.length > 0) onStatus(await saveTeam(Object.fromEntries(team)))
      onDone()
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <main className="onboarding">
      <div className="onboarding-column">
        <Avatar size={168} plush />
        <h1>Cześć, jestem Meld Bot</h1>
        <p>Podłącz subskrypcje, które już masz. Hasła i logowanie zostają w programach dostawców.</p>
        <ul className="accounts" aria-label="Subskrypcje">
          {accounts.map((account) => (
            <AccountRow key={account.provider.id} {...account} onCheck={() => check(account.provider.id)} />
          ))}
        </ul>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={connected.length === 0} onClick={() => void next()}>
          Zacznij
        </button>
        <div className="onboarding-more">
          <button onClick={onKey}>Mam klucz API Groka</button>
          <button onClick={onDone}>Pomiń na razie</button>
        </div>
      </div>
    </main>
  )
}

function AccountRow({ provider, details, error, onCheck }: Account & { onCheck(): void }) {
  return (
    <li data-state={details ? 'ready' : error ? 'off' : 'checking'}>
      <div className="account">
        <ModelIcon provider={provider.id} size={24} />
        <div>
          <strong>{provider.label}</strong> <span>przez {provider.via}</span>
          <small role="status">
            {details ? `Połączono${details.plan ? ` · ${details.plan}` : ''}` : error ? problemOf(error, provider) : 'Sprawdzam…'}
          </small>
        </div>
        {error && (
          <button className="icon" aria-label={`Sprawdź ponownie: ${provider.label}`} title="Sprawdź ponownie" onClick={onCheck}>
            <RotateCw size={15} />
          </button>
        )}
      </div>
      {error && (
        <div className="account-help">
          {error.code === 'missing' ? (
            <a href={provider.install} target="_blank" rel="noreferrer">
              Zainstaluj {provider.via} <ArrowUpRight size={14} />
            </a>
          ) : error.code === 'setup' ? (
            <>
              Uruchom w terminalu: <Command text={provider.login!} />
            </>
          ) : (
            error.message
          )}
        </div>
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
