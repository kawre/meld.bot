import * as Clipboard from 'expo-clipboard'
import { router, useLocalSearchParams } from 'expo-router'
import { useState, useSyncExternalStore } from 'react'
import encodeQR from 'qr'
import { Alert, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { side } from '../../../src/design/tokens'
import { makeLink } from '../../../core/link'
import { languages, t } from '../../../src/i18n'
import { pairDevice } from '../../../src/lib/api'
import { describeDevice, useDevices } from '../../../src/lib/useDevices'
import { isEncrypted, summaryOf } from '../../../src/lib/server'
import { noticeLevels, noticeLevelsNote } from '../../../src/lib/notices'
import { describeUpdate, useServerUpdate } from '../../../src/lib/useServerUpdate'
import { Accounts } from '../Accounts'
import { Apps, Vault } from '../Access'
import { BotPage, botPages, BotRows } from '../Bot'
import { servers, session } from '../connection'
import { useConversations } from '../chats'
import { Dictation } from '../Dictation'
import { chooseLanguage, chooseLook, look, readLanguage, technicalShown } from '../look'
import { Action, Group, Panel, Problem } from '../Panel'
import { canPush, forget, pendingMessage, push, turnOff, turnOn } from '../push'
import { ReadingSettings } from '../ReadingSettings'
import { Subscriptions } from '../Subscriptions'
import { colors } from '../theme'
import { Card } from '../ui/Card'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { Row } from '../ui/Row'
import { Switch } from '../ui/Switch'

export default function Settings() {
  const { page } = useLocalSearchParams<{ page?: string }>()
  const { status, online, server } = useConversations()
  const place = useSyncExternalStore(servers.subscribe, () => servers.titleOf(server.id))
  const technical = useSyncExternalStore(technicalShown.subscribe, technicalShown.read)
  if (!status) return null
  const pages = ([
    { id: 'accounts', title: t('Accounts'), icon: 'agent', body: status.editable && <Accounts status={status} /> },
    { id: 'vault', title: t('Vault'), icon: 'token', body: status.editable && status.vault && <Vault status={status} /> },
    { id: 'apps', title: t('Connected apps'), icon: 'workflow', body: status.editable && status.apps && <Apps status={status} /> },
    { id: 'dictation', title: t('Dictation'), icon: 'mic', body: status.editable && status.dictation !== undefined && <Dictation status={status} /> },
    { id: 'speech', title: t('Reading aloud'), icon: 'speaker', body: status.editable && status.speech !== undefined && <ReadingSettings status={status} /> },
    { id: 'devices', title: t('Devices'), icon: 'qr', body: (status.protected || status.devices) && <Devices /> },
    { id: 'updates', title: t('Updates'), icon: 'retry', body: status.updates && <Updates /> },
  ] as const).filter(p => p.body)
  const serverPage = page === 'server'
  const bot = botPages(status).find(p => p.id === page)
  const current = bot ? { title: bot.title, body: <BotPage page={bot.id} status={status} /> } : pages.find(p => p.id === page)
  const provider = status.providers.find(p => p.id === status.provider)
  return <Panel title={current?.title ?? t(serverPage ? 'Server settings' : 'Settings')}>
    {!online && (serverPage || current) && <Problem message={t('No connection to the server. Changes cannot be saved now.')} />}
    {current ? current.body : serverPage ? <>
      <Group title={place}>
        <Label kind="subheadline" muted>{t('Everything here applies to all devices connected to this server.')}</Label>
        {!status.editable && provider && <Label>{summaryOf(status.ready, provider)}</Label>}
        {pages.length > 0 && <Card divided>
          {pages.map(p => <Row key={p.id} icon={p.icon} title={p.title} trail={<Icon name="chevronRight" size={16} color={colors.muted} />} onPress={() => router.push({ pathname: '/settings', params: { page: p.id } })} />)}
        </Card>}
      </Group>
    </> : <>
      {status.editable && <Subscriptions status={status} />}
      <Group title="Meld Bot">
        <BotRows status={status} onOpen={(page) => router.push({ pathname: '/settings', params: { page } })} />
        <Label kind="footnote" muted>{t('The same in the main chat and in all threads.')}</Label>
      </Group>
      {(pages.length > 0 || provider) && <Card>
        <Row icon="server" trail={<Icon name="chevronRight" size={16} color={colors.muted} />} title={t('Server settings')} note={place} onPress={() => router.push({ pathname: '/settings', params: { page: 'server' } })} />
      </Card>}
      <Group title={t('Theme')}>
        <Card divided>
          {(['dark', 'light', 'system'] as const).map(value => <Row key={value} size="medium" title={t(value === 'dark' ? 'Dark' : value === 'light' ? 'Light' : 'System')}
            selected={look === value} onPress={() => void chooseLook(value)} />)}
        </Card>
        <Label kind="footnote" muted>{t('Changing the theme or language restarts the app.')}</Label>
      </Group>
      <Group title={t('Language')}>
        <Card divided>
          {[{ value: 'system' as const, name: t('System') }, ...languages].map(({ value, name }) =>
            <Row key={value} size="medium" title={name} selected={readLanguage() === value} onPress={() => void chooseLanguage(value)} />)}
        </Card>
      </Group>
      <Group title={t('Actions')}>
        <Card divided>
          {canPush && status.push && <Notifications />}
          <Switch inset label={t('Show technical actions')} note={t('Commands, searches, files and other steps of the work.')} value={technical} onChange={technicalShown.set} />
        </Card>
      </Group>
      {status.protected && <Action label={t('Lock on this device')} work={async () => {
        await forget([server]).catch(error => Alert.alert(t('Notifications'), error.message))
        await servers.lock()
        await session.open()
      }} />}
    </>}
  </Panel>
}

function Notifications() {
  const { server, status } = useConversations()
  const { on, all = false } = useSyncExternalStore(push.subscribe, push.read)
  async function toggle(next: boolean) {
    try {
      await (next ? turnOn(server) : turnOff())
    } catch (error) {
      Alert.alert(t('Something went wrong'), pendingMessage() ?? (error as Error).message)
    }
  }
  const choose = (next: boolean) => void push.choose(next).catch((error: Error) => Alert.alert(t('Something went wrong'), pendingMessage() ?? error.message))
  const problem = pendingMessage()
  return <>
    <Switch inset label={t('Notifications')} note={t('About replies you have not seen, questions and requests that wait for you.')} value={on} onChange={(next) => void toggle(next)} />
    {on && status?.pushLevels && <>
      {noticeLevels.map(({ all: value, label }) => <Row key={label} size="medium" title={t(label)} selected={all === value} onPress={() => choose(value)} />)}
      <Label kind="subheadline" muted style={{ paddingHorizontal: side, paddingVertical: 12 }}>{t(noticeLevelsNote)}</Label>
    </>}
    {problem && <View style={{ paddingHorizontal: side, paddingBottom: 12 }}><Problem message={problem} /></View>}
  </>
}

function Devices() {
  const { connection, online, status } = useConversations()
  const { devices, busy, revoke, error } = useDevices(!!online && !!status?.devices, connection)
  return <>
    {online && status?.devices && <>
      {devices.map(device => {
        const { title, note, action } = describeDevice(device)
        return <Group key={device.id} title={title}>
          <Label muted>{note}</Label>
          {!device.current && <Action label={action} disabled={busy} work={() => revoke(device)} />}
        </Group>
      })}
      <Problem message={error} />
      {devices.length > 0 && <Label muted>{t('Revoking disconnects the device and invalidates its access. It will need a new code to connect again.')}</Label>}
    </>}
    {status?.protected && <Pairing devices={Boolean(status.devices)} />}
  </>
}

function Pairing({ devices }: { devices: boolean }) {
  const { connection, online, status } = useConversations()
  const [code, setCode] = useState('')
  const { password } = connection
  const origin = status?.httpsOrigin ?? connection.origin
  if (!isEncrypted(origin)) return <Label>{t('This server works only on the home network. Connect another phone with the QR code from npm run phone.')}</Label>
  const issue = async () => {
    setCode(devices ? (await pairDevice(connection)).code : password)
  }
  return <>
    <Label>{t('Connect a phone or another computer by scanning a QR code. A device with the code has access to all chats.')}</Label>
    {code && online ? <>
      <SvgXml style={{ backgroundColor: colors.white }} xml={encodeQR(makeLink(origin, code), 'svg')} width="100%" height={280} accessibilityLabel={t('QR code for connecting')} />
      {devices && <Label muted>{t('This code works once and expires in 10 minutes.')}</Label>}
      <Copyable label={t('Address')} value={origin} />
      <Copyable label={t('Access code')} value={code} />
      {devices && <Action label={t('New code')} disabled={!online} work={issue} />}
    </> :
      <Action label={t('Connect a device')} disabled={!online || (!devices && !password)} work={issue} />}
  </>
}

function Copyable({ label, value }: { label: string; value: string }) {
  return <Group title={label}>
    <Label selectable>{value}</Label>
    <Action label={t('Copy')} work={() => Clipboard.setStringAsync(value)} />
  </Group>
}

function Updates() {
  const { connection, online } = useConversations()
  const { update, missing, error, ask } = useServerUpdate(connection)
  if (!update) return <Label>{missing ? t('Could not connect') : t('Loading…')}</Label>
  const { versions, progress, busy, offered } = describeUpdate(update)
  return <>
    <Label>{versions}</Label>
    {progress && <Label muted>{progress}</Label>}
    <Problem message={error} />
    {offered && <Action label={t('Update')} disabled={busy || !online} work={ask} />}
  </>
}
