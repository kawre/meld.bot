import { type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { LEAD, useAgent } from '../lib/agents'
import { hexOf, markOf } from '../lib/marks'
import { lastLine, moved, threadsOf } from '../lib/threads'
import { useReorder } from '../lib/useReorder'
import { when } from '../lib/when'
import type { Chat } from '../types'
import { Dot } from '../ui/Dot'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { LiveAvatar } from './LiveAvatar'
import { ThreadIcon } from './ThreadIcon'

type Props = {
  open: boolean
  narrow: boolean
  chats: Chat[]
  main?: Chat
  /** The open chat; null is a thread that is just being started. */
  active: string | null
  /** Chats with a reply in progress. */
  busy: string[]
  /** What the agent is doing in the main chat right now. */
  doing?: string
  onToggle(open: boolean): void
  onSearch(): void
  /** Missing when the server has no workflows. */
  onWorkflows?(): void
  /** Missing when the server has no connected apps. */
  onConnections?(): void
  onOpen(id: string): void
  onNew(): void
  /** Memory, instructions, skills and the model. */
  onSettings?(): void
  /** What can be done with a chat besides opening and renaming it. */
  actionsOf(chat: Chat): MenuItem[]
  /** Opens the window with the name, look and purpose of a thread. */
  onEdit(chat: Chat): void
  /** The threads on the list in a new order. */
  onArrange(ids: string[]): void
  /** The server and settings at the bottom of the sidebar. */
  foot: ReactNode
}

type Menu = { x: number; y: number; keyboard: boolean; id: string; opener: HTMLElement | null }
type Tip = { title: string; text: string; top: number; left: number }

/** Background and frame of the open chat and, while working, a light running along the frame. */
const mark = <span className="mark"><i /></span>

/** The one agent with its main chat on top, and side threads below. */
export function Sidebar({ open, narrow, chats, main, active, busy, doing, onToggle, onSearch, onWorkflows, onConnections, onOpen, onNew, onSettings, actionsOf, onEdit, onArrange, foot }: Props) {
  const wide = open || narrow
  const { name, role, color } = useAgent(LEAD)
  const threads = threadsOf(chats)
  const archived = threadsOf(chats, true)
  const ids = threads.map(({ id }) => id)
  const { held, of } = useReorder(ids, onArrange)
  const [unfolded, unfold] = useState(false)
  const [tip, setTip] = useState<Tip | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const back = useRef<HTMLElement>(null)
  useEffect(() => setMenu(null), [wide])
  useEffect(() => {
    if (menu || !back.current) return
    back.current.focus()
    back.current = null
  }, [menu])

  function openMenu(target: Element, x: number, y: number, keyboard: boolean) {
    const row = target.closest<HTMLElement>('[data-chat]')
    if (!row) return false
    setTip(null)
    setMenu({ x, y, keyboard, id: row.dataset.chat!, opener: row })
    return true
  }
  const choose = (id: string) => {
    setTip(null)
    onOpen(id)
  }
  const hover = (title: string, text: string) => ({
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse' || menu || held) return
      const box = event.currentTarget.getBoundingClientRect()
      setTip({ title, text, top: Math.min(box.top, innerHeight - 100), left: box.right + 8 })
    },
    onPointerLeave: () => setTip(null),
  })
  const common = (chat: Chat, title: string) => {
    const working = busy.includes(chat.id)
    return {
      'data-chat': chat.id,
      'data-menu': menu?.id === chat.id || undefined,
      'data-working': working || undefined,
      style: { '--agent-color': chat.main ? color : hexOf(markOf(chat).color) } as CSSProperties,
      'aria-current': chat.id === active ? ('true' as const) : undefined,
      label: [title, working && t('Working'), chat.unread && t('New reply')].filter(Boolean).join(', '),
      onPress: () => choose(chat.id),
    }
  }

  const home = main && (wide ? (
    <div className="home-seat">
      <Press className="home" {...common(main, name)}>
        {mark}
        <span className="member-face"><LiveAvatar size={48} agent={LEAD} />{main.unread && <Dot ring />}</span>
        <span className="home-text">
          <strong>{name}</strong>
          <small>{busy.includes(main.id) ? doing || t('Writing…') : lastLine(main) || role}</small>
        </span>
      </Press>
      {onSettings && <Round className="home-settings" size="small" icon="settings" label={t('Meld Bot settings')} onPress={onSettings} />}
    </div>
  ) : (
    <Press className="tile" {...common(main, name)} {...hover(name, lastLine(main) || role)}>
      {mark}
      <span className="member-face"><LiveAvatar size={44} agent={LEAD} />{main.unread && <Dot ring />}</span>
    </Press>
  ))

  const row = (chat: Chat) => {
    const working = busy.includes(chat.id)
    const hold = chat.archived ? undefined : of(chat.id)
    const icon = <span className="thread-seat"><ThreadIcon look={chat} />{chat.unread && <Dot ring />}</span>
    if (!wide) {
      return (
        <li key={chat.id} {...hold}>
          <Press className="tile" {...common(chat, chat.title)} {...hover(chat.title, lastLine(chat))}>
            {mark}
            {icon}
          </Press>
        </li>
      )
    }
    return (
      <li key={chat.id} {...hold}>
        <Row {...common(chat, chat.title)} className="thread-row" lead={<>{mark}{icon}</>}>
          <span className="thread-text" data-unread={chat.unread || undefined}>
            <span className="thread-top">
              <strong title={chat.title}>{chat.title}</strong>
              {chat.updatedAt > 0 && <time>{when(chat.updatedAt, { short: true })}</time>}
            </span>
            <small>{working ? t('Writing…') : lastLine(chat) || chat.goal || t('Nothing said yet')}</small>
          </span>
        </Row>
      </li>
    )
  }

  function renderMenu({ x, y, keyboard, id, opener }: Menu) {
    const chat = chats.find((one) => one.id === id)
    if (!chat) return null
    const place = {
      x, y, keyboard,
      onClose(refocus: boolean) {
        back.current = refocus ? opener : null
        setMenu(null)
      },
    }
    const at = ids.indexOf(id)
    const items: MenuItem[] = [
      { label: t('Open'), icon: 'chat', run: () => choose(id) },
      ...(chat.main ? [] : [{ label: t('Name, icon and purpose'), icon: 'edit' as const, run: () => onEdit(chat) }]),
      ...(at < 0 ? [] : [
        { label: t('Move up'), icon: 'up' as const, stay: true, off: at === 0, run: () => onArrange(moved(ids, id, at - 1)) },
        { label: t('Move down'), icon: 'down' as const, stay: true, off: at === ids.length - 1, run: () => onArrange(moved(ids, id, at + 1)) },
      ]),
      ...actionsOf(chat),
    ]
    return <ContextMenu key={`${x} ${y} ${id}`} {...place} label={chat.main ? name : chat.title} items={items} />
  }

  const toggle = (
    <Round kind="floating" size="large" icon="panel" label={t('Chats panel')} hint={t('Chats panel (Ctrl+B)')} aria-expanded={open} onPress={() => onToggle(!open)} />
  )
  const start = (
    <Round kind={wide ? 'plain' : 'floating'} size={wide ? 'medium' : 'large'} icon="newChat" label={t('New thread')} hint={t('New thread (Ctrl+K)')} aria-current={active === null || undefined} onPress={onNew} />
  )
  const fold = archived.length > 0 && wide && (
    <section className="threads" data-archived="">
      <Press className="threads-fold" aria-expanded={unfolded} onPress={() => unfold(!unfolded)}>
        <Icon name="archive" size={14} />
        <span>{t('Archived')}</span>
        <small>{archived.length}</small>
        <Icon name="chevronDown" size={14} />
      </Press>
      {unfolded && <ul>{archived.map(row)}</ul>}
    </section>
  )

  return (
    <aside
      className="sidebar"
      data-rail={!wide || undefined}
      id="history"
      aria-label={t('Chats')}
      inert={narrow && !open}
      onContextMenu={(event: MouseEvent) => {
        if (openMenu(event.target as Element, event.clientX, event.clientY, event.button !== 2)) event.preventDefault()
      }}
    >
      {narrow && (
        <div className="sidebar-head">
          {toggle}
          {onWorkflows && <Round kind="floating" size="large" icon="workflow" label={t('Workflows')} onPress={onWorkflows} />}
          {onConnections && <Round kind="floating" size="large" icon="connections" label={t('Connections')} onPress={onConnections} />}
          <Round kind="floating" size="large" icon="search" label={t('Search')} hint={t('Search chats')} onPress={onSearch} />
        </div>
      )}
      {home}
      {wide ? (
        <div className="threads-head" data-linked={threads.length > 0 || undefined}><h2>{t('Threads')}</h2>{start}</div>
      ) : (
        <><i className="rail-line" />{start}</>
      )}
      <nav className={wide ? undefined : 'tiles'} aria-label={t('Threads')} onScroll={() => setTip(null)}>
        {threads.length === 0 && wide && <p className="threads-empty">{t('Threads are for matters you come back to, like the stock market or a trip. Each has its own purpose and stays here.')}</p>}
        {threads.length > 0 && <section className="threads" data-dragging={held ? true : undefined}><ul>{threads.map(row)}</ul></section>}
        {fold}
      </nav>
      <div className="sidebar-foot">{foot}</div>
      {tip && !menu && (
        <div className="tip" style={{ top: tip.top, left: tip.left }} aria-hidden="true">
          <strong><span>{tip.title}</span></strong>
          {tip.text && <p>{tip.text}</p>}
        </div>
      )}
      {menu && renderMenu(menu)}
    </aside>
  )
}
