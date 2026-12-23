import { type CSSProperties, useEffect, useEffectEvent, useState } from 'react'
import { LEAD, useAgent } from '../lib/agents'
import { downloadProgram, enterSignInCode, saveTeam, signInState, startSignIn } from '../lib/api'
import { type Account, problemOf } from '../lib/useAccounts'
import type { Assignment, Status } from '../types'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Avatar } from './Agents'
import { ModelIcon } from './ModelIcon'

type Props = {
  accounts: Account[]
  check(id: string): void
  status: Status | null
  onStatus(status: Status): void
  onDone(): void
}

/** Ekran powitalny: podłączanie kont. */
export function Onboarding({ status, accounts, check, onStatus, onDone }: Props) {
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
          {error.code === 'missing' && provider.downloads ? (
            <Download provider={provider} onDone={onCheck} />
          ) : error.code === 'missing' ? (
            <a href={provider.install} target="_blank" rel="noreferrer">
              Zainstaluj {provider.via} <Icon name="openLink" size={14} />
            </a>
          ) : error.code === 'setup' && provider.signsIn ? (
            <SignIn provider={provider} onDone={onCheck} />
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

/** Na serwerze w kontenerze programy pobiera się dopiero tutaj, tylko te wybrane. */
function Download({ provider, onDone }: { provider: Account['provider']; onDone(): void }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function start() {
    setBusy(true)
    setProblem('')
    try {
      await downloadProgram(provider.id)
      onDone()
    } catch (reason) {
      setProblem((reason as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <Button kind="soft" size="small" label={busy ? 'Pobieram…' : `Pobierz ${provider.via}`} busy={busy} onPress={() => void start()} />
      {problem && <span role="alert">{problem}</span>}
    </>
  )
}

/** Logowanie na serwerze: strona dostawcy otwiera się tutaj, a kod przepisuje się w jedną albo drugą stronę. */
function SignIn({ provider, onDone }: { provider: Account['provider']; onDone(): void }) {
  const [page, setPage] = useState<{ url: string; code: string | null } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function run(job: () => Promise<unknown>) {
    setBusy(true)
    setProblem('')
    try {
      await job()
    } catch (reason) {
      setProblem((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const look = useEffectEvent(async () => {
    const state = await signInState(provider.id).then((found) => found.state, () => 'waiting')
    if (state === 'done') return onDone()
    if (state === 'waiting' || busy) return
    setPage(null)
    setCode('')
    setProblem((before) => before || 'Logowanie się nie udało. Zacznij od nowa.')
  })
  useEffect(() => {
    if (!page) return
    const timer = setInterval(() => void look(), 2000)
    return () => clearInterval(timer)
  }, [page])

  const alert = problem && <span role="alert">{problem}</span>
  if (!page) {
    return (
      <>
        <Button kind="soft" size="small" label={busy ? 'Przygotowuję…' : 'Zaloguj'} about={`Zaloguj: ${provider.label}`} busy={busy} onPress={() => void run(async () => setPage(await startSignIn(provider.id)))} />
        {alert}
      </>
    )
  }
  return (
    <form
      className="sign-in"
      onSubmit={(event) => {
        event.preventDefault()
        void run(() => enterSignInCode(provider.id, code))
      }}
    >
      <a href={page.url} target="_blank" rel="noreferrer">
        Otwórz stronę logowania <Icon name="openLink" size={14} />
      </a>
      {page.code ? (
        <span>
          i wpisz na niej kod <Command text={page.code} />
        </span>
      ) : (
        <>
          <span>i wklej kod, który na niej dostaniesz:</span>
          <Field label="Kod ze strony logowania" placeholder="Kod" size="small" value={code} onChange={(event) => setCode(event.target.value)} autoCapitalize="off" autoComplete="off" spellCheck={false} required />
          <Button submit kind="soft" size="small" label={busy ? 'Sprawdzam…' : 'Gotowe'} busy={busy} />
        </>
      )}
      {alert}
    </form>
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
      about={`Kopiuj: ${text}`}
      trail={<Icon name={copied ? 'check' : 'copy'} size={13} />}
      onPress={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
    />
  )
}
