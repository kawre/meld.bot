import { useEffect } from 'react'
import { Face } from '../components/Agents'
import { type Text, t } from '../i18n'
import { useAgent } from '../lib/agents'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'

export type Connection = {
  phase: 'connecting' | 'slow' | 'failed' | 'ready'
  arrived: boolean
  here: boolean
  name: string
  url: string
  reason?: 'refused' | 'silent' | 'unknown' | 'offline' | 'certificate' | 'interrupted' | 'foreign' | 'interface' | 'status'
  status?: number
}

const REASONS: Record<Exclude<Connection['reason'], undefined | 'status'>, Text> = {
  refused: 'The computer at this address is on, but Meldbot is not running there.',
  silent: 'Nothing answers at this address. The server may be off or asleep, or Tailscale may be off here or there.',
  unknown: 'This address was not found. Check whether it is correct and whether Tailscale is on.',
  offline: 'This computer has no network connection.',
  certificate: "The server's security certificate is not valid, so the connection was not opened.",
  interrupted: 'The connection was interrupted. Meldbot on the server may be just starting.',
  foreign: 'Something is running at this address, but it is not Meldbot.',
  interface: 'The server answered, but its interface did not load.',
}

function explain({ phase, arrived, here, reason, status }: Connection) {
  if (phase === 'failed') {
    if (here) return t('Meldbot did not start on this computer. Try again or restart the app.')
    if (reason === 'status') return t('The server answered with error {status}. Meldbot may be just restarting there.', { status: status ?? 0 })
    return t(REASONS[reason ?? 'interrupted'])
  }
  if (phase !== 'slow') return ''
  if (here) return t('This is taking longer than usual.')
  return arrived
    ? t('The server answered, but its interface is still loading. The connection may be slow.')
    : t('This is taking longer than usual. The server may be off or asleep, or Tailscale may be off here or there.')
}

const EXPRESSIONS = { connecting: 'curious', ready: 'curious', slow: 'sleepy', failed: 'sad' }

export function Connecting({ onDrawn, onRetry, onChoose, ...state }: Connection & { onDrawn(): void; onRetry(): void; onChoose(): void }) {
  const { phase, here, name, url } = state
  const look = useAgent()
  const isFailed = phase === 'failed'
  const isStuck = isFailed || phase === 'slow'
  const title = isFailed
    ? here ? t('Meldbot did not start') : t('Could not connect to {name}', { name })
    : here ? t('Starting Meldbot…') : t('Connecting to {name}…', { name })
  useEffect(onDrawn, [])

  return (
    <div className="connecting">
      <div className="titlebar" />
      <main>
        <div className="connecting-face">
          <Face look={{ ...look, expression: EXPRESSIONS[phase] }} size={72} glance="off" />
          {!isFailed && <Spinner size="large" />}
        </div>
        <div role={isFailed ? 'alert' : 'status'}>
          <h1>{title}</h1>
          {isStuck && <p>{explain(state)}</p>}
          {isFailed && !here && <small>{url}</small>}
        </div>
        {isStuck && (
          <div className="connecting-actions">
            <Button label={t('Try again')} onPress={onRetry} autoFocus={isFailed} />
            <Button kind="raised" label={t('Choose another server')} onPress={onChoose} />
          </div>
        )}
      </main>
    </div>
  )
}
