import { useEffect, useEffectEvent, useState } from 'react'
import { LIMITS } from '../../core/adapterLimits.js'
import { fromServer, t, type Text } from '../i18n'
import { useAgents } from '../lib/agents'
import { finishAdapter, getAdapters, removeAdapter, saveAdapter, signInAdapter } from '../lib/api'
import { useTask } from '../lib/useSignIn'
import { namesOf } from '../lib/uses'
import type { Adapter, AdapterKind, Adapters } from '../types'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'
import { Switch } from '../ui/Switch'
import { AdapterIcon } from './AdapterIcon'
import { SaveForm } from './SaveForm'

const states: Record<Adapter['state'], Text> = { on: 'Connected', new: 'Not signed in', expired: 'The sign-in has expired' }

/** Other programs with coding agents, which the user's agents can lead. */
export function AdaptersSettings({ online }: { online: boolean }) {
  const agents = useAgents()
  const [shown, setShown] = useState<Adapters | null>(null)
  const [picked, pick] = useState('')
  const [adding, setAdding] = useState<AdapterKind | null>(null)
  const { problem, run } = useTask()
  const chosen = shown?.adapters.find(({ id }) => id === picked)
  const load = useEffectEvent(() => void run(async () => setShown(await getAdapters())))
  useEffect(() => {
    if (online) load()
  }, [online])

  return (
    <section className="adapters" aria-labelledby="adapters-title">
      <h2 id="adapters-title">{t('Custom adapters')}</h2>
      <p>{t('Agents can lead coding agents in other programs: hand out tasks, read the answers and send corrections. All of them work the same way for your agents.')}</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      {!shown && online && !problem && <div className="loading"><Spinner label={t('Loading…')} /></div>}
      {shown && shown.adapters.length > 0 && (
        <ul className="accounts" aria-label={t('Custom adapters')}>
          {shown.adapters.map((adapter) => (
            <li key={adapter.id}>
              <div className="account">
                <AdapterIcon kind={adapter.kind} />
                <div>
                  <strong>{adapter.name}</strong> <span>{new URL(adapter.address).host}</span>
                  <small role="status">
                    <Dot color={adapter.state === 'on' ? 'var(--good)' : undefined} />
                    {[t(states[adapter.state]), adapter.state === 'on' && namesOf(adapter.agents, agents)].filter(Boolean).join(' · ')}
                  </small>
                </div>
                <Button kind="soft" size="tiny" label={t('Settings')} about={t('Settings: {name}', { name: adapter.name })} onPress={() => pick(adapter.id)} />
              </div>
              {adapter.state !== 'on' && <SignIn key={adapter.address} adapter={adapter} online={online} onDone={setShown} />}
            </li>
          ))}
        </ul>
      )}
      {shown && (
        <div className="ui-field">
          {t('Add an adapter')}
          <ul className="app-choice">
            {shown.kinds.map((kind) => (
              <li key={kind.id}>
                <AdapterIcon kind={kind.id} />
                <span>{kind.name}<small>{fromServer(kind.about)}</small></span>
                <Button kind="soft" size="tiny" label={t('Add')} about={t('Add: {name}', { name: kind.name })} disabled={!online} onPress={() => setAdding(kind)} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {adding && <AddSheet kind={adding} onDone={setShown} onClose={() => setAdding(null)} />}
      {chosen && shown && <AdapterSheet adapter={chosen} example={shown.kinds.find(({ id }) => id === chosen.kind)?.example} onDone={setShown} onClose={() => pick('')} />}
    </section>
  )
}

/** The page opens on this device; its last address does not load, and the user brings it back. */
function SignIn({ adapter, online, onDone }: { adapter: Adapter; online: boolean; onDone(adapters: Adapters): void }) {
  const [page, setPage] = useState('')
  const [answer, setAnswer] = useState('')
  const { busy, problem, run } = useTask()

  return (
    <form
      className="adapter-sign-in"
      onSubmit={(event) => {
        event.preventDefault()
        void run(async () => onDone(await finishAdapter(adapter.id, answer)))
      }}
    >
      {!page ? (
        <Button kind="soft" size="tiny" label={t('Sign in')} about={t('Sign in: {name}', { name: adapter.name })} busy={busy} disabled={!online} onPress={() => void run(async () => setPage((await signInAdapter(adapter.id)).url))} />
      ) : (
        <>
          <ol>
            <li><a href={page} target="_blank" rel="noreferrer">{t('Open the sign-in page')} <Icon name="openLink" size={14} /></a> {t('and choose how much agents may do there. Starting tasks needs more than reading.')}</li>
            <li>{t('Then the browser says that a page at 127.0.0.1 cannot be opened. That is right: copy its whole address and paste it here within a minute.')}</li>
          </ol>
          <div className="app-search">
            <Field size="small" label={t('The address from the browser')} placeholder="http://127.0.0.1:47600/meldbot?code=…" value={answer} required autoComplete="off" onChange={({ target }) => setAnswer(target.value)} />
            <Button submit size="small" label={t('Connect')} busy={busy} disabled={!online || !answer.trim()} />
          </div>
          <Button kind="quiet" size="tiny" label={t('Start again')} disabled={busy} onPress={() => {
            setPage('')
            setAnswer('')
          }} />
        </>
      )}
      {problem && <p className="error" role="alert">{problem}</p>}
    </form>
  )
}

function AddSheet({ kind, onDone, onClose }: { kind: AdapterKind; onDone(adapters: Adapters): void; onClose(): void }) {
  return (
    <Sheet title={kind.name} onClose={onClose}>
      <SaveForm action={t('Add')} onSave={async (field) => {
        onDone(await saveAdapter({ kind: kind.id, name: field('name'), address: field('address') }))
        onClose()
      }}>
        <Address name={kind.name} example={kind.example} />
        <Field above label={t('Name')} name="name" defaultValue={kind.name} maxLength={LIMITS.name} required autoComplete="off" />
      </SaveForm>
    </Sheet>
  )
}

function Address({ name, example, value }: { name: string; example?: string; value?: string }) {
  return (
    <>
      <Field above label={t('Address of {name}', { name })} name="address" defaultValue={value} placeholder={example} maxLength={LIMITS.address} required autoComplete="off" spellCheck={false} />
      <p>{t('The one that starts with https:// and that this server can reach, e.g. in your Tailscale network. The computer has to be on.')}</p>
    </>
  )
}

function AdapterSheet({ adapter, example, onDone, onClose }: { adapter: Adapter; example?: string; onDone(adapters: Adapters): void; onClose(): void }) {
  const agents = useAgents()
  const [sure, setSure] = useState(false)
  const { busy, problem, run } = useTask()
  const change = (what: { agent: string; on: boolean } | { asks: boolean }) => void run(async () => onDone(await saveAdapter({ id: adapter.id, ...what })))

  return (
    <Sheet title={adapter.name} onClose={onClose}>
      <SaveForm
        action={t('Save')}
        onSave={async (field) => {
          onDone(await saveAdapter({ id: adapter.id, name: field('name'), address: field('address') }))
          onClose()
        }}
        extra={
          <Button
            kind="quiet" size="small" danger disabled={busy} label={sure ? t('Remove anyway') : t('Remove')}
            onPress={() => (sure ? void run(async () => {
              onDone(await removeAdapter(adapter.id))
              onClose()
            }) : setSure(true))}
          />
        }
      >
        {problem && <p className="error" role="alert">{problem}</p>}
        <div className="ui-field" role="group" aria-label={t('Agents that may use it')}>
          {t('Agents that may use it')}
          {Object.entries(agents).map(([id, { name }]) => (
            <Switch key={id} label={name} checked={adapter.agents.includes(id)} disabled={busy} onChange={({ target }) => change({ agent: id, on: target.checked })} />
          ))}
        </div>
        <Switch
          label={t('Ask me before each task')} note={t('Without it agents start, correct and stop tasks on their own. Coding agents there can change files and run commands.')}
          checked={adapter.asks} disabled={busy} onChange={({ target }) => change({ asks: target.checked })}
        />
        <Field above label={t('Name')} name="name" defaultValue={adapter.name} maxLength={LIMITS.name} required autoComplete="off" />
        <Address name={adapter.name} example={example} value={adapter.address} />
        {adapter.until && adapter.state === 'on' && <p>{t('Signed in until {date}.', { date: new Date(adapter.until).toLocaleDateString() })}</p>}
      </SaveForm>
    </Sheet>
  )
}
