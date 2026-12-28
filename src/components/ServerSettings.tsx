import { type KeyboardEvent, type ReactNode, useId, useState } from 'react'
import { t, type Text } from '../i18n'
import { describeDevice, useDevices } from '../lib/useDevices'
import { summaryOf } from '../lib/server'
import type { Account } from '../lib/useAccounts'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { Icon, type IconName } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { AccountsSettings } from './AccountsSettings'
import { AppsSettings } from './AppsSettings'
import { DictationSettings } from './DictationSettings'
import { SharedSettings } from './SharedSettings'
import type { ServerUpdate } from '../lib/useUpdateOffer'
import { ServerNotice, Update } from './Update'
import { VaultSettings } from './VaultSettings'

export type SettingsPage = 'general' | 'accounts' | 'instructions' | 'vault' | 'apps' | 'dictation' | 'devices'

const pages: { id: SettingsPage; label: Text; icon: IconName }[] = [
  { id: 'general', label: 'General', icon: 'server' },
  { id: 'accounts', label: 'Accounts', icon: 'user' },
  { id: 'instructions', label: 'Instructions and skills', icon: 'skill' },
  { id: 'vault', label: 'Vault', icon: 'token' },
  { id: 'apps', label: 'Connected apps', icon: 'connections' },
  { id: 'dictation', label: 'Dictation', icon: 'mic' },
  { id: 'devices', label: 'Devices', icon: 'qr' },
]

/** No other device finds the server at such an address. */
const isLocal = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

type Props = {
  /** The page to open on. */
  page: SettingsPage
  /** Name of the open server. */
  name: string
  status: Status | null
  /** Whether the server is responding now. */
  online: boolean
  updates: ServerUpdate
  onReconnect(): void
  accounts: Account[]
  check(id: string): void
  onStatus(status: Status): void
  /** Shows a QR code for another device. */
  onPair(): void
  onClose(): void
}

/** Settings of the server itself, shared by all devices connected to it. Agents are edited where they are used. */
export function ServerSettings({ updates, onReconnect, page, name, status, online, accounts, check, onStatus, onPair, onClose }: Props) {
  const [picked, pick] = useState(page)
  const id = useId()
  const offered = pages.filter((one) =>
    one.id === 'accounts' ? status?.editable : one.id === 'instructions' ? status?.editable && status.shared : one.id === 'vault' ? status?.editable && status.vault : one.id === 'apps' ? status?.editable && status.apps : one.id === 'dictation' ? status?.editable && status.dictation !== undefined : true,
  )
  const shown = offered.some((one) => one.id === picked) ? picked : 'general'

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const at = offered.findIndex((one) => one.id === shown)
    const to = {
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      Home: 0,
      End: offered.length - 1,
    }[event.key]
    if (to === undefined) return
    event.preventDefault()
    const next = (to + offered.length) % offered.length
    pick(offered[next].id)
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus()
  }

  const content: Record<SettingsPage, () => ReactNode> = {
    general: () => <General updates={updates} onReconnect={onReconnect} name={name} status={status} online={online} />,
    accounts: () => <AccountsSettings status={status!} accounts={accounts} check={check} online={online} onStatus={onStatus} />,
    instructions: () => <SharedSettings shared={status!.shared!} online={online} onStatus={onStatus} />,
    vault: () => <VaultSettings place={status!.vault!} online={online} />,
    // Only when it is open: the state of the apps comes from Composio.
    apps: () => <AppsSettings place={status!.apps!} online={online} open={shown === 'apps'} modes={status!.modes} />,
    dictation: () => <DictationSettings status={status!} online={online} />,
    devices: () => <Devices status={status} online={online} onPair={onPair} open={shown === 'devices'} />,
  }

  return (
    <Sheet title={t('Server settings')} onClose={onClose}>
      <div className="settings">
        <div className="settings-nav" role="tablist" aria-label={t('Server settings')} onKeyDown={move}>
          {offered.map((one) => (
            <Row
              key={one.id}
              id={`${id}-${one.id}`}
              role="tab"
              onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' })}
              aria-selected={shown === one.id}
              aria-controls={`${id}-${one.id}-page`}
              tabIndex={shown === one.id ? 0 : -1}
              // Otherwise the window would focus a field on a hidden page.
              data-autofocus={shown === one.id || undefined}
              selected={shown === one.id}
              icon={one.icon}
              title={t(one.label)}
              onPress={() => pick(one.id)}
            />
          ))}
        </div>
        {/* All pages stay mounted, so that switching keeps what was typed. */}
        {offered.map((one) => (
          <div key={one.id} className="settings-page" id={`${id}-${one.id}-page`} role="tabpanel" aria-labelledby={`${id}-${one.id}`} hidden={shown !== one.id}>
            <h3>{t(one.label)}</h3>
            {content[one.id]()}
          </div>
        ))}
      </div>
    </Sheet>
  )
}

function General({ name, status, online, updates, onReconnect }: Pick<Props, 'name' | 'status' | 'online' | 'updates' | 'onReconnect'>) {
  const provider = status?.providers.find(({ id }) => id === status.provider)
  // The app's own address and a local one say nothing.
  const host = location.protocol === 'app:' || isLocal() || location.host === name ? '' : location.host
  return (
    <div className="ui-sheet-content">
      <div className="settings-server">
        <Icon name="server" size={24} />
        <strong>{name}</strong>
        <small role="status">
          <Dot color={updates.progress ? 'var(--muted)' : online ? 'var(--good)' : 'var(--error)'} />
          {[updates.progress ? t('Updating…') : online ? t('Connected') : t('No connection'), host].filter(Boolean).join(' · ')}
        </small>
      </div>
      <p>{t('Everything here applies to all devices connected to this server.')}</p>
      {!online && <ServerNotice updates={updates} offline onReconnect={onReconnect} />}
      {status && !status.editable && provider && <p>{summaryOf(status.ready, provider)}</p>}
      {status?.updates && online && <Update updates={updates} />}
    </div>
  )
}

function Devices({ status, online, onPair, open }: Pick<Props, 'status' | 'online' | 'onPair'> & { open: boolean }) {
  const canPair = Boolean(status?.protected)
  const { devices, busy, revoke, error } = useDevices(open && !!online && !!status?.devices)
  return (
    <div className="ui-sheet-content">
      {online && status?.devices && <>
        {devices.map(device => {
          const { title, note, action } = describeDevice(device)
          return <div key={device.id} className="device-row">
            <div><strong>{title}</strong><p>{note}</p></div>
            {!device.current && <Button kind="soft" size="small" danger disabled={busy}
              label={action} about={`${action} ${title}`} onPress={() => void revoke(device)} />}
          </div>
        })}
        {error && <p className="error" role="alert">{error}</p>}
        {devices.length > 0 && <p>{t('Revoking disconnects the device and invalidates its access. It will need a new code to connect again.')}</p>}
      </>}
      {!online && <p>{t('No connection to the server. Saved chats are still available.')}</p>}
      {canPair && !isLocal() ? (
        <>
          <p>{t('Connect a phone or another computer by scanning a QR code. A device with the code has access to all chats.')}</p>
          <div>
            <Button kind="soft" size="small" icon="qr" label={t('Connect a device')} onPress={onPair} />
          </div>
        </>
      ) : (
        status && (
          <p>
            {canPair
              ? t('You opened Meldbot at a localhost address, which other devices cannot reach. To connect one, open Meldbot at the network address of the server.')
              : t('This server has no access code, so there is no code to connect another device with.')}
          </p>
        )
      )}
    </div>
  )
}
