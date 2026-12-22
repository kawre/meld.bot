import { Ellipsis, Pencil, Share, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useDismiss } from '../lib/useDismiss'

type Props = { title: string; onRename(title: string): void; onShare(): void; onRemove(): void }

/** Tytuł otwartej rozmowy i menu jej akcji. */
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
      <input
        className="chat-title-edit"
        aria-label="Nazwa rozmowy"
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
        <button className="tool" aria-label="Akcje rozmowy" title="Akcje rozmowy" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <Ellipsis size={16} />
        </button>
        {menu && (
          <div className="menu">
            <button
              onClick={() => {
                setMenu(false)
                setDraft(title)
              }}
            >
              <Pencil size={15} /> Zmień nazwę
            </button>
            <button
              onClick={() => {
                setMenu(false)
                onShare()
              }}
            >
              <Share size={15} /> Udostępnij
            </button>
            <button className="danger" onClick={onRemove}>
              <Trash2 size={15} /> Usuń rozmowę
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
