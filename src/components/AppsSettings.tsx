import { type FormEvent, useEffect, useEffectEvent, useState } from 'react'
import { LIMITS, POPULAR } from '../../core/apps.js'
import { fromServer, locale, t, type Text } from '../i18n'
import { agentOf, useAgents } from '../lib/agents'
import { allowApp, connectApp, disconnectApp, getApps, saveAppKey, searchApps } from '../lib/api'
import type { App, Apps, AppUse, FoundApp } from '../types'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'
import { Switch } from '../ui/Switch'
import { SaveForm } from './SaveForm'

/** How often to ask whether the user has signed in. */
const PACE = 3000
const states: Record<App['state'], Text> = {
  on: 'Connected', waiting: 'Waiting for you to sign in', expired: 'The sign-in has expired', failed: 'Signing in did not work', unknown: 'Could not be checked',
}
const outcomes: Partial<Record<AppUse['outcome'], Text>> = { failed: 'failed', refused: 'refused', running: 'not known whether it worked' }

type Props = { place: 'apart' | 'here' | 'off'; online: boolean; /** The page is on the screen now. */ open: boolean }

/** The page of the server settings with the user's apps outside Meldbot: the key to Composio, what is connected and who may use it. */
export function AppsSettings({ place, online, open }: Props) {
  const agents = useAgents()
  const [apps, setApps] = useState<Apps | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  /** Pages to sign in on, by app. They are not kept, so after opening this window again the user starts anew. */
  const [pages, setPages] = useState<Record<string, string>>({})
  const [picked, pick] = useState('')
  const [changing, setChanging] = useState(false)
  const off = place === 'off'
  const waiting = apps?.apps.some(({ state }) => state === 'waiting') ?? false

  /** Whether it worked. */
  async function run(name: string, work: () => Promise<Apps>) {
    setBusy(name)
    try {
      setApps(await work())
      setError('')
      return true
    } catch (reason) {
      setError((reason as Error).message)
      return false
    } finally {
      setBusy('')
    }
  }
  const look = useEffectEvent(() => {
    if (!busy) void getApps().then(setApps, (reason: Error) => setError(reason.message))
  })
  useEffect(() => {
    if (online && open && !off) look()
  }, [online, open, off])
  useEffect(() => {
    if (!waiting || !open || !online) return
    const timer = setInterval(look, PACE)
    return () => clearInterval(timer)
  }, [waiting, open, online])

  const connect = (id: string) => run(id, async () => {
    const { url } = await connectApp(id)
    setPages((before) => ({ ...before, [id]: url }))
    return getApps()
  })
  const names = (ids: string[]) => ids.filter((id) => agents[id]).map((id) => agents[id].name).join(', ')
  const chosen = apps?.apps.find(({ id }) => id === picked)

  return (
    <div className="ui-sheet-content">
      <p>{t('Agents can use your other apps, e.g. read your calendar or send an e-mail. Everything goes through the servers of Composio, which also keep the sign-ins to these apps.')}</p>
      {off && <p>{t('This server has no safe place for the key. Connected apps work in the desktop app and on a server installed with the install command.')}</p>}
      {place === 'here' && <p>{t('On this computer agents work as you, so a command you allow could get to the key.')}</p>}
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      {(error || apps?.problem) && <p className="error" role="alert">{error || fromServer(apps!.problem!)}</p>}
      {online && !off && !apps && !error && <div className="loading"><Spinner label={t('Loading…')} /></div>}
      {apps?.state === 'sealed' && <p>{t('The saved key cannot be opened. Enter it again and connect the apps anew.')}</p>}
      {apps && (!apps.key || changing) && (
        <>
          <div className="account-help"><a href="https://dashboard.composio.dev" target="_blank" rel="noreferrer">{t('Get a key at Composio')} <Icon name="openLink" size={14} /></a></div>
          <SaveForm
            inline
            action={t('Save key')}
            disabled={!online}
            onSave={async (field) => {
              setApps(await saveAppKey(field('key').trim()))
              setChanging(false)
              setError('')
            }}
            extra={changing && <Button kind="quiet" size="small" label={t('Cancel')} onPress={() => setChanging(false)} />}
          >
            <Field above type="password" label={t('API key of your Composio project')} name="key" maxLength={LIMITS.key} required autoComplete="new-password" />
          </SaveForm>
        </>
      )}
      {apps?.key && !changing && (
        <>
          {apps.apps.length > 0 && (
            <ul className="accounts" aria-label={t('Connected apps')}>
              {apps.apps.map((app) => (
                <li key={app.id}>
                  <div className="account">
                    <div>
                      <strong>{app.name}</strong> {app.label && <span>{app.label}</span>}
                      <small role="status">
                        {app.state === 'waiting' ? <Spinner /> : <Dot color={app.state === 'on' ? 'var(--good)' : undefined} />}
                        {[t(states[app.state]), app.state === 'on' && (names(app.agents) || t('No agent'))].filter(Boolean).join(' · ')}
                      </small>
                    </div>
                    <Button kind="soft" size="tiny" label={t('Settings')} about={t('Settings: {name}', { name: app.name })} onPress={() => pick(app.id)} />
                  </div>
                  {['waiting', 'expired', 'failed'].includes(app.state) && (
                    <div className="account-help">
                      {app.state === 'waiting' && pages[app.id] ? (
                        <a href={pages[app.id]} target="_blank" rel="noreferrer">{t('Open the sign-in page')} <Icon name="openLink" size={14} /></a>
                      ) : (
                        <Button kind="soft" size="tiny" label={t('Sign in again')} about={t('Sign in: {name}', { name: app.name })} busy={busy === app.id} disabled={!online} onPress={() => void connect(app.id)} />
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Finder taken={apps.apps.map(({ id }) => id)} busy={busy} online={online} onConnect={(id) => void connect(id)} />
          {apps.log.length > 0 && (
            <div className="ui-field">
              {t('Recent use')}
              <ul className="token-log">
                {apps.log.map((use, index) => <Use key={`${use.at}-${index}`} use={use} nameOf={(id) => agentOf(agents, id).name} />)}
              </ul>
            </div>
          )}
          <KeyActions online={online} onChange={() => setChanging(true)} onForget={() => run('key', () => saveAppKey(''))} />
        </>
      )}
      {chosen && <AppSheet app={chosen} error={error} busy={Boolean(busy)} run={run} onClose={() => pick('')} />}
    </div>
  )
}

/** Useful apps first, and a search for the rest. */
function Finder({ taken, busy, online, onConnect }: { taken: string[]; busy: string; online: boolean; onConnect(id: string): void }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<FoundApp[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const popular: { id: string; name: string; about?: string }[] = POPULAR
  const offered = (found ?? popular).filter(({ id }) => !taken.includes(id))

  async function search(event: FormEvent) {
    event.preventDefault()
    if (!query.trim()) return setFound(null)
    setSearching(true)
    setError('')
    try {
      setFound((await searchApps(query)).apps)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setSearching(false)
    }
  }

  return (
    <div className="ui-field">
      {t('Connect an app')}
      <form className="app-search" onSubmit={(event) => void search(event)}>
        <Field
          type="search" size="small" label={t('Search other apps')} placeholder={t('Search other apps')} value={query} maxLength={60} autoComplete="off"
          onChange={({ target }) => {
            setQuery(target.value)
            if (!target.value) setFound(null)
          }}
        />
        <Button submit kind="soft" size="small" label={t('Search')} busy={searching} disabled={!online} />
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {found && offered.length === 0 && <p>{t('Nothing found. Apps that need their own registration are not shown.')}</p>}
      <ul className="app-choice">
        {offered.map(({ id, name, about }) => (
          <li key={id}>
            <span>{name}{about && <small>{about}</small>}</span>
            <Button kind="soft" size="tiny" label={t('Connect')} about={t('Connect: {name}', { name })} busy={busy === id} disabled={!online || Boolean(busy)} onPress={() => onConnect(id)} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function KeyActions({ online, onChange, onForget }: { online: boolean; onChange(): void; onForget(): void }) {
  const [sure, setSure] = useState(false)
  return (
    <div className="ui-field">
      {t('Key to Composio: saved')}
      {sure && <p>{t('Agents will lose all these apps. Composio keeps the sign-ins, so disconnect the apps first if you do not want that.')}</p>}
      <div className="skill-actions">
        <Button kind="soft" size="tiny" label={t('Change key')} disabled={!online} onPress={onChange} />
        <Button kind="quiet" size="tiny" danger label={sure ? t('Remove key anyway') : t('Remove key')} disabled={!online} onPress={() => (sure ? onForget() : setSure(true))} />
      </div>
    </div>
  )
}

type SheetProps = { app: App; error: string; busy: boolean; run(name: string, work: () => Promise<Apps>): Promise<boolean>; onClose(): void }

function AppSheet({ app, error, busy, run, onClose }: SheetProps) {
  const agents = useAgents()
  const [sure, setSure] = useState(false)
  return (
    <Sheet title={app.name} onClose={onClose}>
      <SaveForm
        action={t('Save')}
        onSave={async (field) => {
          if (await run(app.id, () => allowApp(app.id, { label: field('label') }))) onClose()
        }}
        extra={
          <Button
            kind="quiet" size="small" danger disabled={busy} label={sure ? t('Are you sure? You will have to sign in again') : t('Disconnect')}
            onPress={() => (sure ? void run(app.id, () => disconnectApp(app.id)).then((done) => done && onClose()) : setSure(true))}
          />
        }
      >
        {error && <p className="error" role="alert">{error}</p>}
        <Field above label={t('Which account it is (your note)')} name="label" defaultValue={app.label} maxLength={LIMITS.label} autoComplete="off" placeholder={t('E.g. home e-mail')} />
        <div className="ui-field" role="group" aria-label={t('Agents that may use it')}>
          {t('Agents that may use it')}
          {Object.entries(agents).map(([id, { name }]) => (
            <Switch key={id} label={name} checked={app.agents.includes(id)} disabled={busy} onChange={({ target }) => void run(app.id, () => allowApp(app.id, { agent: id, on: target.checked }))} />
          ))}
        </div>
        <p>{t('They read without asking. Sending, changing and deleting always needs your yes, each time, with the whole content shown.')}</p>
      </SaveForm>
    </Sheet>
  )
}

function Use({ use: { at, agent, asker, app, action, kind, outcome }, nameOf }: { use: AppUse; nameOf(id: string): string }) {
  const time = new Date(at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const end = outcomes[outcome]
  return (
    <li>
      <span>{[nameOf(agent), app].filter(Boolean).join(' · ')}{end && <span className="error"> · {t(end)}</span>}</span>
      <small>{[action, kind && t(kind === 'read' ? 'only reading' : 'a change'), asker && t('asked by {name}', { name: nameOf(asker) }), time].filter(Boolean).join(' · ')}</small>
    </li>
  )
}
