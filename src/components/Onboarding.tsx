import { type CSSProperties, useState } from 'react'
import { LEAD, useAgent } from '../lib/agents'
import { saveTeam } from '../lib/api'
import { type Account, problemOf, useAccounts } from '../lib/useAccounts'
import type { Assignment, Status } from '../types'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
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
    <main className="onboarding" style={{ '--tint': useAgent(LEAD).color } as CSSProperties}>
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
        <Button label="Zacznij" disabled={connected.length === 0} onPress={() => void next()} />
        <div className="onboarding-more">
          <Button kind="quiet" size="small" label="Mam klucz API Groka" onPress={onKey} />
          <Button kind="quiet" size="small" label="Pomiń na razie" onPress={onDone} />
        </div>
      </div>
    </main>
  )
}

function AccountRow({ provider, details, error, onCheck }: Account & { onCheck(): void }) {
  return (
    <li>
      <div className="account">
        <ModelIcon provider={provider.id} size={24} />
        <div>
          <strong>{provider.label}</strong> <span>przez {provider.via}</span>
          <small role="status">
            <Dot color={details ? 'var(--good)' : error ? undefined : 'var(--edge)'} />
            {details ? `Połączono${details.plan ? ` · ${details.plan}` : ''}` : error ? problemOf(error, provider) : 'Sprawdzam…'}
          </small>
        </div>
        {error && (
          <Round icon="retry" label={`Sprawdź ponownie: ${provider.label}`} hint="Sprawdź ponownie" onPress={onCheck} />
        )}
      </div>
      {error && (
        <div className="account-help">
          {error.code === 'missing' ? (
            <a href={provider.install} target="_blank" rel="noreferrer">
              Zainstaluj {provider.via} <Icon name="openLink" size={14} />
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
    <Button
      className="command"
      kind="soft"
      size="tiny"
      label={text}
      about={`Kopiuj polecenie ${text}`}
      trail={<Icon name={copied ? 'check' : 'copy'} size={13} />}
      onPress={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
    />
  )
}
