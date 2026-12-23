import { useEffect, useId, useRef } from 'react'
import type { SheetProps } from '../design/contract'
import { Round } from './Round'

/** Okno nad aplikacją. Nagłówek i `ui-sheet-actions` stoją w miejscu, przewija się tylko `ui-sheet-content`. */
export function Sheet({ title, onClose, children }: SheetProps & { onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    // Domyślnie fokus dostałby przycisk zamykania.
    const target = element.querySelector<HTMLElement>('[data-autofocus], details[open] input:required, .ui-sheet-form input:required') ?? element
    target.focus()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="ui-sheet"
      tabIndex={-1}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="ui-sheet-body">
        <header>
          <h2 id={id}>{title}</h2>
          <Round icon="close" label="Zamknij" onPress={onClose} />
        </header>
        {children}
      </div>
    </dialog>
  )
}
