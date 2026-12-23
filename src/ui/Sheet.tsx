import { useEffect, useId, useRef } from 'react'
import type { SheetProps } from '../design/contract'
import { t } from '../i18n'
import { Round } from './Round'

/** A window above the app. The header and `ui-sheet-actions` stay in place; only `ui-sheet-content` scrolls. */
export function Sheet({ title, wide, onClose, children }: SheetProps & { onClose(): void; /** For a picture: as wide as the screen allows. */ wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    // By default the close button would get focus.
    const target = element.querySelector<HTMLElement>('[data-autofocus], details[open] input:required, .ui-sheet-form input:required') ?? element
    target.focus()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="ui-sheet"
      data-wide={wide}
      tabIndex={-1}
      aria-labelledby={id}
      // A window opened from inside this one reaches it here too.
      onClose={(event) => event.target === event.currentTarget && onClose()}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="ui-sheet-body">
        <header>
          <h2 id={id}>{title}</h2>
          <Round icon="close" label={t('Close')} onPress={onClose} />
        </header>
        {children}
      </div>
    </dialog>
  )
}
