import { type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { locale, t, type Text } from '../i18n'
import { LEAD, useAgent } from '../lib/agents'
import { type Age, byAge, lastLine, threadsOf } from '../lib/threads'
import type { Chat } from '../types'
import { Dot } from '../ui/Dot'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { LiveAvatar } from './LiveAvatar'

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
  onRename(chat: Chat, title: string): void
  /** The server and settings at the bottom of the sidebar. */
  foot: ReactNode
}

type Menu = { x: number; y: number; keyboard: boolean; id: string; view: 'list' | 'name'; opener: HTMLElement | null }
type Tip = { title: string; text: string; top: number; left: number }

const ages: Record<Age, Text> = { today: 'Today', yesterday: 'Yesterday', week: 'Last 7 days', older: 'Older' }
/** Background and frame of the open chat and, while working, a light running along the frame. */
const mark = <span className="mark"><i /></span>

/** The hour for today, the weekday for this week and the date before that. */
export function shortTime(time: number) {
  const midnight = new Date().setHours(0, 0, 0, 0)
  return new Date(time).toLocaleString(locale(), time >= midnight ? { hour: '2-digit', minute: '2-digit' } : time >= midnight - 6 * 864e5 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })
}

/** The one agent with its main chat on top, and side threads below. */
export function Sidebar({ open, narrow, chats, main, active, busy, doing, onToggle, onSearch, onWorkflows, onConnections, onOpen, onNew, onSettings, actionsOf, onRename, foot }: Props) {
  const wide = open || narrow
  const { name, role, color } = useAgent(LEAD)
  const threads = threadsOf(chats)
  const archived = threadsOf(chats, true)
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
    setMenu({ x, y, keyboard, id: row.dataset.chat!, view: 'list', opener: row })
    return true
  }
  const choose = (id: string) => {
    setTip(null)
    onOpen(id)
  }
  const hover = (title: string, text: string) => ({
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse' || menu) return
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
      style: { '--agent-color': color } as CSSProperties,
      'aria-current': chat.id === active ? ('true' as const) : undefined,
      label: [title, working && t('Working'), chat.unread && t('New reply')].filter(Boolean).join(', '),
      onPress: () => choose(chat.id),
    }
  }

  const home = main && (wide ? (
    <div className="home-seat">
      <Press className="home" {...common(main, name)}>
        {mark}
        <span className="member-face"><LiveAvatar size={52} agent={LEAD} />{main.unread && <Dot ring />}</span>
        <span className="home-text">
          <strong>{name}</strong>
          <small>{busy.includes(main.id) ? doing || t('Writing…') : lastLine(main) || role}</small>
        </span>
      </Press>
      {onSettings && <Round className="home-settings" icon="settings" label={t('Memory, instructions and skills')} onPress={onSettings} />}
    </div>
  ) : (
    <Press className="tile" {...common(main, name)} {...hover(name, lastLine(main) || role)}>
      {mark}
      <span className="member-face"><LiveAvatar size={44} agent={LEAD} />{main.unread && <Dot ring />}</span>
    </Press>
  ))

  const row = (chat: Chat) => {
    const working = busy.includes(chat.id)
    if (!wide) {
      return (
        <li key={chat.id}>
          <Press className="tile" {...common(chat, chat.title)} {...hover(chat.title, lastLine(chat))}>
            {mark}
            <span className="thread-sign">{[...chat.title.trim()][0]?.toUpperCase()}{chat.unread && <Dot ring />}</span>
          </Press>
        </li>
      )
    }
    return (
      <li key={chat.id}>
        <Row {...common(chat, chat.title)} className="thread-row" lead={mark}>
          <span className="thread-text">
            <span className="thread-title">
              <strong data-unread={chat.unread || undefined} title={chat.title}>{chat.title}</strong>
              {chat.unread ? <Dot /> : <time>{shortTime(chat.updatedAt)}</time>}
            </span>
            <small>
              {chat.former && <span className="agent-tag" title={t('Once a chat with {name}', { name: chat.former })}>{chat.former}</span>}
              <span>{working ? t('Writing…') : lastLine(chat)}</span>
            </small>
          </span>
        </Row>
      </li>
    )
  }

  function renderMenu({ x, y, keyboard, id, view, opener }: Menu) {
    const chat = chats.find((one) => one.id === id)
    if (!chat) return null
    const place = {
      x, y, keyboard,
      onClose(refocus: boolean) {
        back.current = refocus ? opener : null
        setMenu(null)
      },
    }
    if (view === 'name') {
      return <ContextMenu key="name" {...place} label={t('Rename')} items={[]} naming={{ value: chat.title, action: t('Save'), save: (title) => title !== chat.title && onRename(chat, title) }} />
    }
    const items: MenuItem[] = [
      { label: t('Open'), icon: 'chat', run: () => choose(id) },
      ...(chat.main ? [] : [{ label: t('Rename'), icon: 'rename' as const, stay: true, run: () => setMenu((now) => now && { ...now, view: 'name' }) }]),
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
        <div className="threads-head"><h2>{t('Threads')}</h2>{start}</div>
      ) : (
        <><i className="rail-line" />{start}</>
      )}
      <nav className={wide ? undefined : 'tiles'} aria-label={t('Threads')} onScroll={() => setTip(null)}>
        {threads.length === 0 && wide && <p className="threads-empty">{t('A thread is a clean place for a separate topic. Meld Bot knows the same about you in each of them.')}</p>}
        {wide ? byAge(threads).map(([age, group]) => (
          <section key={age} className="threads">
            <h3>{t(ages[age])}</h3>
            <ul>{group.map(row)}</ul>
          </section>
        )) : <ul>{threads.map(row)}</ul>}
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
