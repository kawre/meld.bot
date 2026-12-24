import encodeQR from 'qr'
import { t } from '../i18n'
import { Sheet } from '../ui/Sheet'

/** A QR code and a code to copy for another device. */
export function Pairing({ link, code, onClose }: { link: string; code: string; onClose(): void }) {
  return (
    <Sheet title={t('Connect a device')} onClose={onClose}>
      <div className="ui-sheet-content pairing">
        <img alt={t('QR code for connecting')} src={`data:image/svg+xml,${encodeURIComponent(encodeQR(link, 'svg'))}`} />
        <p>{t("Scan it with your phone's camera or in Meldbot on another computer. It holds the address and access code, so there is nothing to type. Anyone with this code has access to all chats.")}</p>
        <dl>
          <dt>{t('Server URL')}</dt>
          <dd>{location.origin}</dd>
          <dt>{t('Access code')}</dt>
          <dd>{code}</dd>
        </dl>
      </div>
    </Sheet>
  )
}
