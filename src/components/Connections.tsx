import type { ReactNode } from 'react'
import { t } from '../i18n'
import type { Status } from '../types'
import { Spinner } from '../ui/Spinner'
import { AppsSettings } from './AppsSettings'

type Props = {
  narrow: boolean
  nav?: ReactNode
  status: Status | null
  online: boolean
  onSetup(): void
}

/** Connected apps through Composio, as its own top-level pane. */
export function Connections({ narrow, nav, status, online, onSetup }: Props) {
  return (
    <main className="main pane connections-pane">
      {narrow && nav && <header className="topbar">{nav}</header>}
      <div className="pane-body">
        <div className="pane-head">
          <h1>{t('Connections')}</h1>
        </div>
        {!status && online ? (
          <div className="loading"><Spinner size="large" label={t('Loading…')} /></div>
        ) : (
          <AppsSettings place={status?.editable && status.apps ? status.apps : 'off'} online={online} open onSetup={onSetup} />
        )}
      </div>
    </main>
  )
}
