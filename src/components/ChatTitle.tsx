import { useRef, useState } from 'react'
import { t } from '../i18n'
import { useDismiss } from '../lib/useDismiss'
import { Field } from '../ui/Field'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'

type Props = { title: string; onRename(title: string): void; onShare(): void; onRemove(): void }

/** Title of the open chat and its action menu. */
export function ChatTitle({ title, onRename, onShare, onRemove }: Props) {
  const [menu, setMenu] = useState(false)
  const [draft, setDraft] = useState<string | null>(null)
  const area = useRef<HTMLDivElement>(null)
  useDismiss(menu, area, () => setMenu(false))

  function save() {
    const name = draft?.trim()
    if (name && name !== title) onRename(name)
    setDraft(null)
  }

  if (draft !== null) {
    return (
      <Field
        className="chat-title-edit"
        size="small"
        label={t('Chat name')}
        autoFocus
        maxLength={80}
        value={draft}
        onFocus={({ currentTarget }) => currentTarget.select()}
        onChange={({ target }) => setDraft(target.value)}
        onBlur={save}
        onKeyDown={({ key, nativeEvent }) => {
          if (key === 'Enter' && !nativeEvent.isComposing) save()
          if (key === 'Escape') setDraft(null)
        }}
      />
    )
  }
  return (
    <div className="chat-title">
      <h1>{title}</h1>
      <div className="menu-area" ref={area}>
        <Round size="small" icon="more" label={t('Chat actions')} aria-expanded={menu} onPress={() => setMenu(!menu)} />
        {menu && (
          <div className="ui-menu">
            <Row
              size="small"
              icon="rename"
              title={t('Rename')}
              onPress={() => {
                setMenu(false)
                setDraft(title)
              }}
            />
            <Row
              size="small"
              icon="share"
              title={t('Share')}
              onPress={() => {
                setMenu(false)
                onShare()
              }}
            />
            <Row size="small" danger icon="remove" title={t('Delete chat')} onPress={onRemove} />
          </div>
        )}
      </div>
    </div>
  )
}
