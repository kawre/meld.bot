import { PanelLeft, Plus, Search, Settings2, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Chat } from '../types'
import { Avatar } from './Agents'
import { LiveAvatar } from './LiveAvatar'

type Props = {
  open: boolean
  narrow: boolean
  searching: boolean
  onSearching(value: boolean): void
  chats: Chat[]
  activeId?: string
  busy: string[]
  onToggle(open: boolean): void
  onOpen(id: string | null): void
  onRemove(chat: Chat): void
  onSettings(): void
}

/** Dzisiaj godzina, wcześniej data. */
function shortTime(time: number) {
  const today = time >= new Date().setHours(0, 0, 0, 0)
  return new Date(time).toLocaleString('pl', today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' })
}

/** Ostatnia wiadomość jako zwykły tekst, bez znaczników Markdowna. */
function preview(chat: Chat) {
  const last = chat.messages.at(-1)
  const text = last?.text || last?.error || last?.files?.map(({ name }) => name).join(', ') || ''
  return text
    .slice(0, 400)
    .replace(/^```.*$|^[\s|:-]+$/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`#>|~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Wąski pasek z awatarami, po rozwinięciu lista rozmów z podglądem. */
export function Sidebar(props: Props) {
  const { open, narrow, searching, chats, activeId, busy, onSearching, onToggle, onOpen, onRemove, onSettings } = props
  const [query, setQuery] = useState('')
  const [tip, setTip] = useState<{ chat: Chat; top: number; left: number } | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const wide = open || narrow
  const needle = wide && searching ? query.trim().toLocaleLowerCase('pl') : ''
  const found = chats
    .filter((chat) => chat.title.toLocaleLowerCase('pl').includes(needle))
    .sort((a, b) => b.updatedAt - a.updatedAt)

  useEffect(() => {
    if (open && searching) search.current?.focus()
    else setQuery('')
  }, [open, searching])

  const hover = (chat: Chat) => ({
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse') return
      const box = event.currentTarget.getBoundingClientRect()
      setTip({ chat, top: Math.min(box.top, innerHeight - 100), left: box.right + 8 })
    },
    onPointerLeave: () => setTip(null),
  })
  const pick = (id: string | null) => {
    setTip(null)
    onOpen(id)
  }
  const line = (chat: Chat) => (busy.includes(chat.id) ? 'Pisze…' : preview(chat))

  const label = (chat: Chat) => (chat.unread ? `${chat.title}, nowa odpowiedź` : chat.title)

  const toggle = (
    <button
      className="icon outlined"
      aria-label="Historia rozmów"
      title="Historia rozmów (Ctrl+B)"
      aria-expanded={open}
      onClick={() => onToggle(!open)}
    >
      <PanelLeft size={17} />
    </button>
  )
  const searchButton = (
    <button className="icon outlined" aria-label="Szukaj" title="Szukaj" aria-pressed={searching} onClick={() => onSearching(!searching)}>
      <Search size={16} />
    </button>
  )
  const newButton = (
    <button className="icon outlined" aria-label="Nowa rozmowa" title="Nowa rozmowa (Ctrl+K)" onClick={() => pick(null)}>
      <Plus size={18} />
    </button>
  )

  return (
    <aside className="sidebar" id="history" aria-label="Rozmowy" inert={narrow && !open}>
      {wide ? (
        <>
          {narrow && (
            <div className="sidebar-head">
              {toggle}
              {searchButton}
            </div>
          )}
          {searching ? (
            <input
              ref={search}
              className="search"
              type="search"
              placeholder="Szukaj rozmów"
              aria-label="Szukaj rozmów"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return
                event.stopPropagation()
                onSearching(false)
              }}
            />
          ) : (
            <button className="home" aria-current={activeId ? undefined : 'page'} onClick={() => pick(null)}>
              <LiveAvatar size={56} />
              Meld Bot
            </button>
          )}
          <div className="section">
            <h2>Rozmowy</h2>
            {newButton}
          </div>
          <nav onScroll={() => setTip(null)}>
            <ul>
              {found.map((chat) => (
                <li key={chat.id} {...hover(chat)}>
                  <button
                    className="chat-link"
                    aria-label={label(chat)}
                    aria-current={chat.id === activeId ? 'page' : undefined}
                    onClick={() => pick(chat.id)}
                  >
                    <LiveAvatar size={38} agent={chat.agent} busy={busy.includes(chat.id)} />
                    <span>
                      <span className="line">
                        <strong>{chat.title}</strong>
                        <time>{shortTime(chat.updatedAt)}</time>
                      </span>
                      <span className="line">
                        <small>{line(chat)}</small>
                        {chat.unread && <i className="dot" />}
                      </span>
                    </span>
                  </button>
                  <button
                    className="icon remove"
                    aria-label={`Usuń: ${chat.title}`}
                    onClick={() => {
                      setTip(null)
                      onRemove(chat)
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
            {needle && found.length === 0 && <p className="empty">Brak pasujących rozmów.</p>}
          </nav>
          <button className="account" onClick={onSettings}>
            <span className="icon outlined">
              <Settings2 size={16} />
            </span>
            Ustawienia
          </button>
        </>
      ) : (
        <>
          <nav className="tiles" onScroll={() => setTip(null)}>
            {found.map((chat) => (
              <button
                key={chat.id}
                className="tile"
                aria-label={label(chat)}
                aria-current={chat.id === activeId ? 'page' : undefined}
                onClick={() => pick(chat.id)}
                {...hover(chat)}
              >
                <LiveAvatar size={42} agent={chat.agent} busy={busy.includes(chat.id)} />
                {chat.unread && <i className="dot" />}
              </button>
            ))}
          </nav>
          {newButton}
          <button className="icon outlined" aria-label="Ustawienia" title="Ustawienia" onClick={onSettings}>
            <Settings2 size={16} />
          </button>
        </>
      )}

      {tip && (
        <div className="tip" style={{ top: tip.top, left: tip.left }} aria-hidden="true">
          <strong>
            <Avatar size={18} agent={tip.chat.agent} />
            <span>{tip.chat.title}</span>
          </strong>
          <p>{line(tip.chat)}</p>
        </div>
      )}
    </aside>
  )
}
