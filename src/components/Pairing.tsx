import { useEffect, useState } from 'react'
import encodeQR from 'qr'
import { makeLink } from '../../core/link.js'
import { t } from '../i18n'
import { getPassword, pairDevice } from '../lib/api'
import { Button } from '../ui/Button'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'

/** A QR code and a code to copy for another device. */
export function Pairing({ origin, devices, onClose }: { origin: string; devices: boolean; onClose(): void }) {
  const [code, setCode] = useState(devices ? '' : getPassword())
  const [busy, setBusy] = useState(devices)
  const [error, setError] = useState('')

  async function issue() {
    setBusy(true)
    setError('')
    try {
      const next = await pairDevice()
      setCode(next.code)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (devices) void issue()
  }, [devices])

  return (
    <Sheet title={t('Connect a device')} onClose={onClose}>
      <div className="ui-sheet-content pairing">
        {busy && !code && <Spinner label={t('Loading…')} />}
        {error && (
          <>
            <p className="error" role="alert">{error}</p>
            <Button kind="soft" size="small" label={t('Try again')} onPress={() => void issue()} />
          </>
        )}
        {code && (
          <>
            <img alt={t('QR code for connecting')} src={`data:image/svg+xml,${encodeURIComponent(encodeQR(makeLink(origin, code), 'svg'))}`} />
            <p>{devices
              ? t("Scan it with your phone's camera or in Meldbot on another computer. This code works once and expires in 10 minutes.")
              : t("Scan it with your phone's camera or in Meldbot on another computer. It holds the address and access code, so there is nothing to type. Anyone with this code has access to all chats.")}</p>
            <dl>
              <dt>{t('Server URL')}</dt>
              <dd>{origin}</dd>
              <dt>{t('Access code')}</dt>
              <dd>{code}</dd>
            </dl>
            {devices && <div><Button kind="soft" size="small" busy={busy} label={t('New code')} onPress={() => void issue()} /></div>}
          </>
        )}
      </div>
    </Sheet>
  )
}
