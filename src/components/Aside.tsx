import type { ReactNode } from 'react'
import { t } from '../i18n'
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
