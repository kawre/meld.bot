import { PanelLeft, Plus, Search, Settings2, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Chat } from '../types'

type Props = {
  open: boolean
  narrow: boolean
  chats: Chat[]
  activeId?: string
  onToggle(open: boolean): void
  onOpen(id: string | null): void
  onRemove(chat: Chat): void
  onSettings(): void
}

function period(time: number) {
  const midnight = new Date().setHours(0, 0, 0, 0)
  if (time >= midnight) return 'Dzisiaj'
  if (time >= midnight - 864e5) return 'Wczoraj'
  if (time >= midnight - 7 * 864e5) return 'Ostatnie 7 dni'
  return 'Wcześniej'
}

const initial = (title: string) => (title.match(/[\p{L}\p{N}]/u)?.[0] ?? '•').toLocaleUpperCase('pl')

/** Wąski pasek ze skrótami, po rozwinięciu pełna historia. */
export function Sidebar({ open, narrow, chats, activeId, onToggle, onOpen, onRemove, onSettings }: Props) {
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const needle = open ? query.trim().toLocaleLowerCase('pl') : ''
  const found = chats
    .filter((chat) => chat.title.toLocaleLowerCase('pl').includes(needle))
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const groups = Map.groupBy(found, (chat) => period(chat.updatedAt))

  const actions = [
    { label: 'Nowa rozmowa', hint: ' (Ctrl+K)', Icon: Plus, run: () => onOpen(null) },
    {
      label: 'Szukaj',
      hint: '',
      Icon: Search,
      run: () => {
        onToggle(true)
        requestAnimationFrame(() => search.current?.focus())
      },
    },
    { label: 'Ustawienia', hint: '', Icon: Settings2, run: onSettings },
  ]

  return (
    <aside className="sidebar" id="history" aria-label="Rozmowy" inert={narrow && !open}>
      <button
        className="icon outlined"
        aria-label="Historia rozmów"
        title="Historia rozmów (Ctrl+B)"
        aria-expanded={open}
        onClick={() => onToggle(!open)}
      >
        <PanelLeft size={17} />
      </button>

      {open || narrow ? (
        <>
          <input
            ref={search}
            className="search"
            type="search"
            placeholder="Szukaj rozmów"
            aria-label="Szukaj rozmów"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <nav>
            {[...groups].map(([name, items]) => (
              <section key={name}>
                <h2>{name}</h2>
                <ul>
                  {items.map((chat) => (
                    <li key={chat.id}>
                      <button
                        className="chat-link"
                        aria-current={chat.id === activeId ? 'page' : undefined}
                        onClick={() => onOpen(chat.id)}
                      >
                        {chat.title}
                      </button>
                      <button className="icon remove" aria-label={`Usuń: ${chat.title}`} onClick={() => onRemove(chat)}>
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {found.length === 0 && (
              <p className="empty">{needle ? 'Brak pasujących rozmów.' : 'Twoje rozmowy pojawią się tutaj.'}</p>
            )}
          </nav>
        </>
      ) : (
        <nav className="tiles">
          {found.map((chat) => (
            <button
              key={chat.id}
              className="tile"
              aria-label={chat.title}
              title={chat.title}
              aria-current={chat.id === activeId ? 'page' : undefined}
              onClick={() => onOpen(chat.id)}
            >
              <span>{initial(chat.title)}</span>
            </button>
          ))}
        </nav>
      )}

      <div className="sidebar-foot">
        {actions.map(({ label, hint, Icon, run }) => (
          <button key={label} className="action" aria-label={label} title={label + hint} onClick={run}>
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}
