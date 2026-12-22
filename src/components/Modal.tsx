import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

type Props = { title: string; onClose(): void; children: ReactNode }

/** Nagłówek i `modal-actions` stoją w miejscu, przewija się tylko `modal-content`. */
export function Modal({ title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    // Domyślnie fokus dostałby przycisk zamykania.
    const target = element.querySelector<HTMLElement>('[data-autofocus], details[open] input:required, .modal-form input:required') ?? element
    target.focus()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="settings"
      tabIndex={-1}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="settings-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon" aria-label="Zamknij" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
