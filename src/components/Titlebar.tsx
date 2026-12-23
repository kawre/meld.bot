import type { ReactNode } from 'react'
import { Round } from '../ui/Round'
import { AsideButton } from './Aside'

type Props = {
  narrow: boolean
  sidebar: boolean
  /** Panel po prawej stronie rozmowy. */
  aside: boolean
  /** Tytuł otwartej rozmowy; na ekranie startowym pusto. */
  children?: ReactNode
  onSidebar(open: boolean): void
  onAside(open: boolean): void
  onSearch(): void
  /** Brak funkcji oznacza, że nie ma dokąd przejść. */
  back?: () => void
  forward?: () => void
}

/** Górny pasek: nawigacja, tytuł rozmowy i miejsce na przyciski okna. */
export function Titlebar({ narrow, sidebar, aside, children, onSidebar, onAside, onSearch, back, forward }: Props) {
  return (
    <div className="titlebar">
      {!narrow && (
        <div className="titlebar-left">
          <Round
            size="small"
            icon="panel"
            label="Panel agentów"
            hint="Panel agentów (Ctrl+B)"
            aria-expanded={sidebar}
            aria-controls="history"
            onPress={() => onSidebar(!sidebar)}
          />
          <Round size="small" icon="back" label="Wstecz" disabled={!back} onPress={back} />
          <Round size="small" icon="forward" label="Dalej" disabled={!forward} onPress={forward} />
          <Round size="small" icon="search" label="Szukaj" hint="Szukaj rozmów" onPress={onSearch} />
        </div>
      )}
      {children}
      {!narrow && (
        <div className="titlebar-right">
          <AsideButton size="small" open={aside} onPress={() => onAside(!aside)} />
        </div>
      )}
    </div>
  )
}
