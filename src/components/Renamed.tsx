import { t } from '../i18n'
import type { Chat } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'

export function Renamed({ chat, onUndo, onKeep }: { chat: Chat; onUndo(): void; onKeep(): void }) {
  if (!chat.renamed) return null
  return (
    <div className="renamed" role="status">
      <Icon name="rename" size={16} />
      <p><strong>{t('New name: {title}', { title: chat.title })}</strong> <span>{t('Before: {title}', { title: chat.renamed.from })}</span></p>
      <Button kind="soft" size="tiny" label={t('Undo')} onPress={onUndo} />
      <Round size="small" icon="close" label={t('Keep the new name')} onPress={onKeep} />
    </div>
  )
}
