import { ArrowLeft, ArrowRight, PanelLeft, Search } from 'lucide-react'
import type { ReactNode } from 'react'

type Props = {
  narrow: boolean
  sidebar: boolean
  /** Tytuł otwartej rozmowy; na ekranie startowym pusto. */
  children?: ReactNode
  onSidebar(open: boolean): void
  onSearch(): void
  /** Brak funkcji oznacza, że nie ma dokąd przejść. */
  back?: () => void
  forward?: () => void
}

/** Górny pasek: nawigacja, tytuł rozmowy i miejsce na przyciski okna. */
export function Titlebar({ narrow, sidebar, children, onSidebar, onSearch, back, forward }: Props) {
  return (
    <div className="titlebar">
      {!narrow && (
        <div className="titlebar-left">
          <button
            className="tool"
            aria-label="Panel agentów"
            title="Panel agentów (Ctrl+B)"
            aria-expanded={sidebar}
            aria-controls="history"
            onClick={() => onSidebar(!sidebar)}
          >
            <PanelLeft size={15} />
          </button>
          <button className="tool" aria-label="Wstecz" title="Wstecz" disabled={!back} onClick={back}>
            <ArrowLeft size={15} />
          </button>
          <button className="tool" aria-label="Dalej" title="Dalej" disabled={!forward} onClick={forward}>
            <ArrowRight size={15} />
          </button>
          <button className="tool" aria-label="Szukaj" title="Szukaj rozmów" onClick={onSearch}>
            <Search size={15} />
          </button>
        </div>
      )}
      {children}
    </div>
  )
}
