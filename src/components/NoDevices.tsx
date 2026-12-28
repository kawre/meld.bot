import { useState } from 'react'
import { t } from '../i18n'
import { CODE_COMMAND } from '../lib/server'
import { Button } from '../ui/Button'
import { Sheet } from '../ui/Sheet'
import { Command } from './Command'

export function NoDevices() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button className="no-devices" kind="quiet" size="small" icon="info" label={t('I have no connected devices')} onPress={() => setOpen(true)} />
      {open && (
        <Sheet compact title={t('Get the code from the server')} onClose={() => setOpen(false)}>
          <div className="ui-sheet-content code-help">
            <p>{t('Open a terminal on the server, for example over SSH, and run this command:')}</p>
            <Command text={CODE_COMMAND} />
            <p>{t('It shows the access code, and a QR code too if the server knows its address. Scan the QR code or enter the address and code by hand.')}</p>
            <small>{t('Without Docker, run npm run code in the Meldbot folder. With npm run phone, the access code is below the QR code.')}</small>
          </div>
        </Sheet>
      )}
    </>
  )
}
