import { useState } from 'react'
import { LIMITS, POPULAR } from '../../core/apps.js'
import { fromServer, t } from '../i18n'
import { agentOf, useAgents } from '../lib/agents'
import { allowApp, disconnectApp, saveAppKey } from '../lib/api'
import { appStates, KEYS, useApps, useAppSearch } from '../lib/useApps'
import { describeAppUse, namesOf, type Used } from '../lib/uses'
import type { App, Apps } from '../types'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { Empty } from '../ui/Empty'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'
import { Switch } from '../ui/Switch'
import { AppIcon } from './AppIcon'
import { SaveForm } from './SaveForm'

type Props = { place: 'apart' | 'here' | 'off'; online: boolean; /** The page is on the screen now. */ open: boolean; modes?: boolean; onSetup?(): void }

/** The user's apps outside Meldbot: what is connected and who may use it. In the server settings also the key to Composio. */
export function AppsSettings({ place, online, open, modes, onSetup }: Props) {
  const agents = useAgents()
  const off = place === 'off'
  const { apps, setApps, error, setError, busy, pages, run, connect } = useApps({ off, online, open })
  const [picked, pick] = useState('')
  const [changing, setChanging] = useState(false)
  const chosen = apps?.apps.find(({ id }) => id === picked)

  return (
    <div className="ui-sheet-content">
      <p>{t('Agents can use your other apps, e.g. read your calendar or send an e-mail. Everything goes through the servers of Composio, which also keep the sign-ins to these apps.')}</p>
      {off && <p>{t('This server has no safe place for the key. Connected apps work in the desktop app and on a server installed with the install command.')}</p>}
      {place === 'here' && !onSetup && <p>{t('On this computer agents work as you, so a command you allow could get to the key.')}</p>}
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      {(error || apps?.problem) && <p className="error" role="alert">{error || fromServer(apps!.problem!)}</p>}
      {online && !off && !apps && !error && <div className="loading"><Spinner label={t('Loading…')} /></div>}
      {apps?.state === 'sealed' && !onSetup && <p>{t('The saved key cannot be opened. Enter it again and connect the apps anew.')}</p>}
      {apps && !apps.key && onSetup && (
        <div className="apps-setup">
          <Empty icon="connections" text={apps.state === 'sealed' ? t('Connecting apps has to be set up again.') : t('Connecting apps needs a one-time setup.')} />
          <Button size="small" label={apps.state === 'sealed' ? t('Set up again') : t('Set up')} onPress={onSetup} />
        </div>
      )}
      {apps && (!apps.key || changing) && !onSetup && (
        <>
          <div className="account-help"><a href={KEYS} target="_blank" rel="noreferrer">{t('Get a key at Composio')} <Icon name="openLink" size={14} /></a></div>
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
                    <AppIcon id={app.id} name={app.name} />
                    <div>
                      <strong>{app.name}</strong> {app.label && <span>{app.label}</span>}
                      <small role="status">
                        {app.state === 'waiting' ? <Spinner /> : <Dot color={app.state === 'on' ? 'var(--good)' : undefined} />}
                        {[t(appStates[app.state]), app.state === 'on' && namesOf(app.agents, agents)].filter(Boolean).join(' · ')}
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
                {apps.log.map((use, index) => <Use key={`${use.at}-${index}`} {...describeAppUse(use, (id) => agentOf(agents, id).name)} />)}
              </ul>
            </div>
          )}
          {!onSetup && <KeyActions online={online} onChange={() => setChanging(true)} onForget={() => run('key', () => saveAppKey(''))} />}
        </>
      )}
      {chosen && <AppSheet app={chosen} error={error} busy={Boolean(busy)} modes={modes} run={run} onClose={() => pick('')} />}
    </div>
  )
}

/** Useful apps first, and a search for the rest. */
function Finder({ taken, busy, online, onConnect }: { taken: string[]; busy: string; online: boolean; onConnect(id: string): void }) {
  const { query, write, found, search, busy: searching, problem: error } = useAppSearch()
  const popular: { id: string; name: string; about?: string }[] = POPULAR
  const offered = (found ?? popular).filter(({ id }) => !taken.includes(id))

  return (
    <div className="ui-field">
      {t('Connect an app')}
      <form className="app-search" onSubmit={(event) => {
        event.preventDefault()
        void search()
      }}>
        <Field
          type="search" size="small" label={t('Search other apps')} placeholder={t('Search other apps')} value={query} maxLength={60} autoComplete="off"
          onChange={({ target }) => write(target.value)}
        />
        <Button submit kind="soft" size="small" label={t('Search')} busy={searching} disabled={!online} />
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {found && offered.length === 0 && <p>{t('Nothing found. Apps that need their own registration are not shown.')}</p>}
      <ul className="app-choice">
        {offered.map(({ id, name, about }) => (
          <li key={id}>
            <AppIcon id={id} name={name} />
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

type SheetProps = { app: App; error: string; busy: boolean; modes?: boolean; run(name: string, work: () => Promise<Apps>): Promise<boolean>; onClose(): void }

function AppSheet({ app, error, busy, modes, run, onClose }: SheetProps) {
  const agents = useAgents()
  const [sure, setSure] = useState(false)
  return (
    <Sheet title={app.name} onClose={onClose}>
      <SaveForm
        action={t('Save')}
        onSave={async (field) => {
          if (await run(app.id, () => allowApp(app.id, { label: field('label') }))) onClose()
        }}
        message={sure ? t('Are you sure? You will have to sign in again') : ''}
        extra={
          <Button
            kind="quiet" size="small" danger disabled={busy} label={sure ? t('Confirm') : t('Disconnect')}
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
        <p>{t(modes ? 'They read without asking. Sending, changing and deleting needs your yes, each time, with the whole content shown, except in a chat with full access.' : 'They read without asking. Sending, changing and deleting needs your yes, each time, with the whole content shown.')}</p>
      </SaveForm>
    </Sheet>
  )
}

function Use({ title, end, note }: Used) {
  return (
    <li>
      <span>{title}{end && <span className="error"> · {end}</span>}</span>
      <small>{note}</small>
    </li>
  )
}
