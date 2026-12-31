import { useState } from 'react'
import { View } from 'react-native'
import { LIMITS as appLimits, POPULAR } from '../../core/appCatalog'
import { HEADER, isPassword, LIMITS } from '../../core/tokens'
import { t } from '../../src/i18n'
import { agentOf, LEAD, useAgents } from '../../src/lib/agents'
import { allowApp, disconnectApp, removeToken, saveAppKey } from '../../src/lib/api'
import { maySendSecrets } from '../../src/lib/server'
import { appStates, KEYS, useApps, useAppSearch } from '../../src/lib/useApps'
import { describeAppUse, describeTokenUse, mayUse, type Used } from '../../src/lib/uses'
import { sendToken, type TokenDraft, useVault, vaultText } from '../../src/lib/useVault'
import type { App, Status } from '../../src/types'
import { AppIcon } from './AppIcon'
import { useConversations } from './chats'
import { Action, confirm, Group, Problem, Website } from './Panel'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Row } from './ui/Row'
import { Switch } from './ui/Switch'
import { colors } from './theme'

const Permission = ({ ids, toggle }: { ids: string[]; toggle(on: boolean): void }) =>
  <Switch label={t('Meld Bot may use it')} note={t('In the main chat, in threads and in workflows.')} value={ids.includes(LEAD)} onChange={toggle} />

function Log({ entries }: { entries: Used[] }) {
  if (!entries.length) return null
  return <Group title={t('Recent use')}>
    {entries.map(({ title, note, end }, i) => <Label key={i} kind="footnote">{[title, end, note].filter(Boolean).join(' · ')}</Label>)}
  </Group>
}

export function Vault({ status }: { status: Status }) {
  const { connection, online } = useConversations()
  const place = status.vault ?? 'off'
  const { vault, setVault, error, loading, reset } = useVault({ place, online: !!online }, connection)
  const agents = useAgents()
  const [draft, set] = useState<(TokenDraft & { rev: number })>()
  const safe = maySendSecrets(status, place, connection.origin)
  if (draft && safe && vault?.state === 'on') {
    const password = isPassword(draft)
    const field = (key: 'name' | 'about' | 'value' | 'header' | 'hosts', label: string, maxLength?: number) =>
      <Field above key={key} label={label} code maxLength={maxLength} secureTextEntry={key === 'value'}
        placeholder={key === 'value' && draft.id ? t(password ? 'Saved. Enter a new one to change it' : 'Saved. Paste a new one to replace it') : undefined}
        value={draft[key]} onChangeText={value => set({ ...draft, [key]: value })} />
    return <>
      {field('name', t(password ? 'Password name' : 'Token name'), LIMITS.name)}
      {field('about', t('What it is for'), LIMITS.about)}
      {field('value', t(password ? 'Password' : 'Token'), password ? LIMITS.password : LIMITS.value)}
      {!password && field('hosts', t('Addresses it may be sent to'))}
      {!password && field('header', t('Header it is sent in'))}
      <Permission ids={draft.agents} toggle={on => set({ ...draft, agents: on ? [LEAD] : [] })} />
      {!password && <Switch label={t('Meld Bot may read its text')} value={draft.reveal} onChange={reveal => set({ ...draft, reveal })}
        note={t('Only for command-line programs. The text then goes to the model and can leak through anything the agent runs, because it works on that computer.')} />}
      <Action label={t('Save')} disabled={!online || !draft.name.trim() || (!password && !draft.hosts.trim()) || (!draft.id && !draft.value.trim())} work={async () => {
        setVault(await sendToken(draft, draft.rev, connection))
        set(undefined)
      }} />
      <Button kind="quiet" label={t('Cancel')} onPress={() => set(undefined)} />
      {draft.id && <Action danger label={t(password ? 'Delete password' : 'Delete token')} disabled={!online} work={async () => {
        setVault(await removeToken(draft.id!, draft.rev, connection))
        set(undefined)
      }} />}
    </>
  }
  return <>
    <Label muted>{t(vaultText[place])}</Label>
    <Problem message={error} />
    {loading && <Label>{t('Loading…')}</Label>}
    {vault?.state === 'sealed' && <>
      <Label>{t('The saved tokens cannot be opened, because their key is missing or has changed.')}</Label>
      <Action danger label={t('Delete them and start over')} disabled={!online} work={reset} />
    </>}
    {vault?.state === 'on' && <>
      {!safe && <Problem message={t('Use HTTPS or Tailscale to send secrets.')} />}
      {vault.tokens.map(token => <Row key={token.id} icon="token" title={token.name} note={[isPassword(token) && t('Opens locked files'), mayUse(token.agents)].filter(Boolean).join(' · ') || undefined}
        disabled={!safe} onPress={() => set({ ...token, rev: vault.rev, value: '', hosts: token.hosts.join(', ') })} />)}
      <Button icon="add" label={t('New token')} disabled={!safe || !online} onPress={() => set({
        rev: vault.rev, name: '', about: '', value: '', hosts: '', header: HEADER, reveal: false, agents: [LEAD],
      })} />
      <Button icon="add" label={t('New password')} disabled={!safe || !online} onPress={() => set({
        rev: vault.rev, kind: 'password', name: '', about: '', value: '', hosts: '', header: '', reveal: false, agents: [LEAD],
      })} />
      <Log entries={vault.log.map(use => describeTokenUse(use, id => agentOf(agents, id).name))} />
    </>}
  </>
}

export function Apps({ status }: { status: Status }) {
  const { connection, online } = useConversations()
  const place = status.apps ?? 'off'
  const agents = useAgents()
  const [key, setKey] = useState('')
  const [changing, change] = useState(false)
  const [selected, select] = useState('')
  const state = useApps({ online: !!online, off: place === 'off', open: true }, connection)
  const { apps, error, run, pages, connect } = state
  const search = useAppSearch(connection)
  const busy = !!state.busy || !online
  const editing = apps?.apps.find(app => app.id === selected)
  if (place === 'off') return <Label>{t('This server has no safe place for the key. Connected apps work in the desktop app and on a server installed with the install command.')}</Label>
  if (!apps) return error ? <Problem message={error} /> : <Label>{t('Loading…')}</Label>
  if (editing) return <AppEditor key={editing.id} app={editing} state={state} close={() => select('')} />
  const offered = (search.found ?? POPULAR).filter(item => !apps.apps.some(app => app.id === item.id))
  return <>
    <Label muted>{t('Meld Bot can use your other apps, e.g. read your calendar or send an e-mail. Everything goes through the servers of Composio, which also keep the sign-ins to these apps.')}</Label>
    {place === 'here' && <Label>{t('On this computer Meld Bot works as you, so a command you allow could get to the key.')}</Label>}
    <Problem message={error || apps.problem} />
    {apps.state === 'sealed' && <Label>{t('The saved key cannot be opened. Enter it again and connect the apps anew.')}</Label>}
    {!apps.key || changing || apps.state === 'sealed' ? <>
      <Website url={KEYS} label={t('Get a key at Composio')} />
      {maySendSecrets(status, place, connection.origin) ? <>
        <Field above code secureTextEntry label={t('API key of your Composio project')} value={key} maxLength={appLimits.key} onChangeText={setKey} />
        <Button label={t('Save key')} disabled={busy || !key.trim()} onPress={async () => {
          if (await run('key', () => saveAppKey(key.trim(), connection))) { setKey(''); change(false) }
        }} />
      </> : <Problem message={t('Use HTTPS or Tailscale to send secrets.')} />}
      {changing && <Button kind="quiet" label={t('Cancel')} onPress={() => { setKey(''); change(false) }} />}
    </> : <>
      {apps.apps.map(app => <View key={app.id} style={{ gap: 10 }}>
        <Row lead={<AppIcon id={app.id} name={app.name} />} title={app.name} note={[app.label || t(appStates[app.state]), mayUse(app.agents)].filter(Boolean).join(' · ')} onPress={() => select(app.id)} />
        {app.state !== 'on' && (app.state === 'waiting' && pages[app.id] ?
          <Website url={pages[app.id]} label={t('Open the sign-in page')} /> :
          <Button kind="raised" label={t('Sign in again')} disabled={busy} onPress={() => void connect(app.id)} />)}
      </View>)}
      <Group title={t('Connect an app')}>
        <Field label={t('Search other apps')} placeholder={t('Search other apps')} value={search.query} onChangeText={search.write} maxLength={60} />
        <Button kind="raised" icon="search" label={t('Search')} busy={search.busy} disabled={!online} onPress={search.search} />
        <Problem message={search.problem} />
        {!offered.length && <Label>{t('Nothing found. Apps that need their own registration are not shown.')}</Label>}
        {offered.map(app => <Row key={app.id} lead={<AppIcon id={app.id} name={app.name} />} trail={<Icon name="add" size={20} color={colors.muted} />}
          title={t('Connect: {name}', { name: app.name })} disabled={busy} onPress={() => void connect(app.id)} />)}
      </Group>
      <Log entries={apps.log.map(use => describeAppUse(use, id => agentOf(agents, id).name))} />
      <Button kind="raised" label={t('Change key')} disabled={busy} onPress={() => change(true)} />
      <Button kind="quiet" danger label={t('Remove key')} disabled={busy} onPress={() => confirm(t('Remove key'), () => void run('key', () => saveAppKey('', connection)),
        t('Meld Bot will lose all these apps. Composio keeps the sign-ins, so disconnect the apps first if you do not want that.'))} />
    </>}
  </>
}

function AppEditor({ app, state, close }: { app: App; state: ReturnType<typeof useApps>; close(): void }) {
  const { connection, online, status } = useConversations()
  const [label, set] = useState(app.label)
  const busy = !!state.busy || !online
  return <Group title={app.name}>
    <Problem message={state.error} />
    <Field above label={t('Which account it is (your note)')} value={label} maxLength={appLimits.label} onChangeText={set} />
    <Button label={t('Save')} disabled={busy} onPress={async () => {
      if (await state.run(app.id, () => allowApp(app.id, { label }, connection))) close()
    }} />
    <Label muted>{t(status?.modes ? 'It reads without asking. Sending, changing and deleting needs your yes, each time, with the whole content shown, except in a chat with full access.' : 'It reads without asking. Sending, changing and deleting needs your yes, each time, with the whole content shown.')}</Label>
    <Permission ids={app.agents} toggle={on => {
      if (!busy) void state.run(app.id, () => allowApp(app.id, { agent: LEAD, on }, connection))
    }} />
    <Button kind="quiet" label={t('Done')} onPress={close} />
    <Button kind="quiet" danger disabled={busy} label={t('Disconnect')} onPress={() => confirm(t('Disconnect'), async () => {
      if (await state.run(app.id, () => disconnectApp(app.id, connection))) close()
    }, t('Are you sure? You will have to sign in again'))} />
  </Group>
}
