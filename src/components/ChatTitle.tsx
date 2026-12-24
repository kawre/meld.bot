import { useRef, useState } from 'react'
import { t } from '../i18n'
import { useDismiss } from '../lib/useDismiss'
import { Field } from '../ui/Field'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'

type Props = {
  title: string
  /** A workflow is removed for good, so it needs a second click. */
  workflow?: boolean
  onRename(title: string): void
  onShare?(): void
  onRemove(): void
}

/** Title of the open chat or workflow and its action menu. */
export function ChatTitle({ title, workflow, onRename, onShare, onRemove }: Props) {
  const [menu, setMenu] = useState(false)
  const [asked, setAsked] = useState(false)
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
        label={workflow ? t('Name of the workflow') : t('Chat name')}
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
        <Round size="small" icon="more" label={workflow ? t('Workflow actions') : t('Chat actions')} aria-expanded={menu} onPress={() => {
          setAsked(false)
          setMenu(!menu)
        }} />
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
            {onShare && (
              <Row
                size="small"
                icon="share"
                title={t('Share')}
                onPress={() => {
                  setMenu(false)
                  onShare()
                }}
              />
            )}
            <Row size="small" danger icon="remove" title={!workflow ? t('Delete chat') : asked ? t('Remove for good?') : t('Remove the workflow')} onPress={() => (workflow && !asked ? setAsked(true) : onRemove())} />
          </div>
        )}
      </div>
    </div>
  )
}
