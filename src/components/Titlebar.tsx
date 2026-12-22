import { ArrowLeft, ArrowRight, PanelLeft, Search, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Chat } from '../types'
import { Ball, chatColor } from './Balls'

type Props = {
  narrow: boolean
  sidebar: boolean
  tabs: Chat[]
  activeId?: string
  busy: string[]
  onSidebar(open: boolean): void
  onSearch(): void
  onOpen(id: string | null): void
  onClose(id: string): void
  /** Brak funkcji oznacza, że nie ma dokąd przejść. */
  back?: () => void
  forward?: () => void
}

/** Górny pasek: nawigacja, otwarte rozmowy jako karty i miejsce na przyciski okna. */
export function Titlebar({ narrow, sidebar, tabs, activeId, busy, onSidebar, onSearch, onOpen, onClose, back, forward }: Props) {
  const strip = useRef<HTMLElement>(null)
  useEffect(() => {
    strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeId, tabs.length])

  return (
    <div className="titlebar">
      {!narrow && (
        <>
          <div className="titlebar-left">
            <button
              className="tool"
              aria-label="Historia rozmów"
              title="Historia rozmów (Ctrl+B)"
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
            <button className="tool" aria-label="Szukaj" title="Szukaj" onClick={onSearch}>
              <Search size={15} />
            </button>
          </div>
          <nav
            className="tabs"
            aria-label="Otwarte rozmowy"
            ref={strip}
            onWheel={({ currentTarget, deltaY }) => {
              currentTarget.scrollLeft += deltaY
            }}
          >
            <div className="tab" aria-current={activeId ? undefined : 'page'}>
              <button onClick={() => onOpen(null)}>Start</button>
            </div>
            {tabs.map((chat) => (
              <div
                key={chat.id}
                className="tab is-chat"
                aria-current={chat.id === activeId ? 'page' : undefined}
                // Środkowy przycisk myszy zamyka kartę, jak w przeglądarce.
                onAuxClick={(event) => event.button === 1 && onClose(chat.id)}
              >
                <button title={chat.title} onClick={() => onOpen(chat.id)}>
                  <Ball size={16} color={chatColor(chat.id)} busy={busy.includes(chat.id)} />
                  <span>{chat.title}</span>
                </button>
                {chat.unread && <i className="dot" />}
                <button className="tab-close" aria-label={`Zamknij kartę: ${chat.title}`} onClick={() => onClose(chat.id)}>
                  <X size={13} />
                </button>
              </div>
            ))}
          </nav>
        </>
      )}
    </div>
  )
}
