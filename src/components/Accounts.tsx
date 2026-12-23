import { useEffect, useEffectEvent, useState } from 'react'
import { fromServer, t } from '../i18n'
import { downloadProgram, enterSignInCode, signInState, startSignIn } from '../lib/api'
import { type Account, problemOf } from '../lib/useAccounts'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Spinner } from '../ui/Spinner'
import { ModelIcon } from './ModelIcon'

/** One subscription: its live state and what to do to connect it. */
export function AccountRow({ provider, details, error, onCheck }: Account & { onCheck(): void }) {
  return (
    <li>
      <div className="account">
        <ModelIcon provider={provider.id} size={24} />
        <div>
          <strong>{provider.label}</strong> <span>{t('through {name}', { name: provider.via ?? '' })}</span>
          <small role="status">
            {details || error ? <Dot color={details ? 'var(--good)' : undefined} /> : <Spinner />}
            {details ? [t('Connected'), details.plan && fromServer(details.plan)].filter(Boolean).join(' · ') : error ? problemOf(error, provider) : t('Checking…')}
          </small>
        </div>
        {error && (
          <Round icon="retry" label={t('Check again: {name}', { name: provider.label })} hint={t('Check again')} onPress={onCheck} />
        )}
      </div>
      {error && (
        <div className="account-help">
          {error.code === 'missing' && provider.downloads ? (
            <Download provider={provider} onDone={onCheck} />
          ) : error.code === 'missing' ? (
            <a href={provider.install} target="_blank" rel="noreferrer">
              {t('Install')} {provider.via} <Icon name="openLink" size={14} />
            </a>
          ) : error.code === 'setup' && provider.signsIn ? (
            <SignIn provider={provider} onDone={onCheck} />
          ) : error.code === 'setup' ? (
            <>
              {t('Run in a terminal:')} <Command text={provider.login!} />
            </>
          ) : (
            error.message
          )}
        </div>
      )}
    </li>
  )
}

/** On the container server programs are downloaded only here, and only the picked ones. */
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
      <Button kind="soft" size="small" label={busy ? t('Downloading…') : t('Download {name}', { name: provider.via ?? '' })} busy={busy} onPress={() => void start()} />
      {problem && <span role="alert">{problem}</span>}
    </>
  )
}

/** Signing in on the server: the provider's page opens here, and the code is copied one way or the other. */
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
    setProblem((before) => before || t('Signing in failed. Start again.'))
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
        <Button kind="soft" size="small" label={busy ? t('Preparing…') : t('Sign in')} about={t('Sign in: {name}', { name: provider.label })} busy={busy} onPress={() => void run(async () => setPage(await startSignIn(provider.id)))} />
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
        {t('Open the sign-in page')} <Icon name="openLink" size={14} />
      </a>
      {page.code ? (
        <span>
          {t('where you enter the code')} <Command text={page.code} />
        </span>
      ) : (
        <>
          <span>{t('and paste the code it gives you:')}</span>
          <Field label={t('Code from the sign-in page')} placeholder={t('Code')} size="small" value={code} onChange={(event) => setCode(event.target.value)} autoCapitalize="off" autoComplete="off" spellCheck={false} required />
          <Button submit kind="soft" size="small" label={busy ? t('Checking…') : t('Done')} busy={busy} />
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
      about={t('Copy: {text}', { text })}
      trail={<Icon name={copied ? 'check' : 'copy'} size={13} />}
      onPress={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
    />
  )
}
