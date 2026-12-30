import { type ReactNode, useRef, useState } from 'react'
import { t } from '../i18n'
import { useDismiss } from '../lib/useDismiss'
import { Field } from '../ui/Field'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import type { MenuItem } from './ContextMenu'

type Props = {
  title: string
  /** Drawn before the title. */
  lead?: ReactNode
  /** Name of the field and of the menu. */
  about: { name: string; actions: string }
  /** Missing when the name is fixed, like that of the main chat. */
  onRename?(title: string): void
  items: MenuItem[]
}

/** Title of the open chat or workflow and its action menu. */
export function ChatTitle({ title, lead, about, onRename, items }: Props) {
  const [draft, setDraft] = useState<string | null>(null)

  function save() {
    const name = draft?.trim()
    if (name && name !== title) onRename?.(name)
    setDraft(null)
  }

  if (draft !== null) {
    return (
      <Field
        className="chat-title-edit"
        size="small"
        label={about.name}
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
      {lead}
      <h1>{title}</h1>
      <Actions label={about.actions} items={[...(onRename ? [{ label: t('Rename'), icon: 'rename' as const, run: () => setDraft(title) }] : []), ...items]} />
    </div>
  )
}

/** The three dots and the menu under them. */
export function Actions({ label, items, large }: { label: string; items: MenuItem[]; large?: boolean }) {
  const [menu, setMenu] = useState(false)
  const [asked, setAsked] = useState('')
  const area = useRef<HTMLDivElement>(null)
  useDismiss(menu, area, () => setMenu(false))
  return (
    <div className="menu-area" ref={area}>
      <Round kind={large ? 'floating' : 'plain'} size={large ? 'large' : 'small'} icon="more" label={label} aria-expanded={menu} onPress={() => {
        setAsked('')
        setMenu(!menu)
      }} />
      {menu && (
        <div className="ui-menu">
          {items.map((item) => (
            <Row
              key={item.label}
              size="small"
              danger={item.danger}
              disabled={item.off}
              icon={item.icon}
              title={asked === item.label ? item.sure : item.label}
              onPress={() => {
                if (item.sure && asked !== item.label) return setAsked(item.label)
                setMenu(false)
                item.run()
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
