import type { ReactNode } from 'react'
import { t } from '../i18n'
import { Button } from '../ui/Button'
import { Round } from '../ui/Round'

type ButtonProps = { open: boolean; onPress(): void }

/** The panel toggle in the top right corner of the chat. */
export function AsideButton({ open, onPress }: ButtonProps) {
  return (
    <Round
      kind="floating"
      size="large"
      icon="aside"
      label={t('Chat panel')}
      aria-expanded={open}
      aria-controls="aside"
      onPress={onPress}
    />
  )
}

type View = 'browser' | 'files'

/** What the panel shows, when there is more than one thing. */
export function AsideTabs({ shown, onPick }: { shown: View; onPick(view: View): void }) {
  return (
    <div className="aside-tabs" role="group" aria-label={t('Chat panel')}>
      <Button kind="quiet" size="tiny" icon="browser" label={t('Browser')} pressed={shown === 'browser'} onPress={() => onPick('browser')} />
      <Button kind="quiet" size="tiny" icon="file" label={t('Files')} pressed={shown === 'files'} onPress={() => onPick('files')} />
    </div>
  )
}

type Props = { open: boolean; narrow: boolean; onClose(): void; children: ReactNode }

/** The panel to the right of the chat. In a narrow window it slides over the chat. */
export function Aside({ open, narrow, onClose, children }: Props) {
  return (
    <aside className="aside" id="aside" aria-label={t('Chat panel')} inert={!open}>
      {narrow && <AsideButton open={open} onPress={onClose} />}
      <div className="aside-content">{children}</div>
    </aside>
  )
}
