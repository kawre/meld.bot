import type { ReactNode } from 'react'
import { t } from '../i18n'
import type { Status } from '../types'
import { Spinner } from '../ui/Spinner'
import { AdaptersSettings } from './AdaptersSettings'
import { AppsSettings } from './AppsSettings'

type Props = {
  narrow: boolean
  nav?: ReactNode
  status: Status | null
  online: boolean
  onSetup(): void
}

/** Connected apps through Composio and other programs with coding agents, as a top-level pane of their own. */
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
          <>
            <h2>{t('Apps')}</h2>
            <AppsSettings place={status?.editable && status.apps ? status.apps : 'off'} online={online} open modes={status?.modes} onSetup={onSetup} />
            {status?.editable && status.adapters && <AdaptersSettings online={online} />}
          </>
        )}
      </div>
    </main>
  )
}
