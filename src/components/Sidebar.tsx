import { type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../i18n'
import { LEAD, useAgent } from '../lib/agents'
import { hexOf, markOf } from '../lib/marks'
import { below, besides, type Branch, lastLine, moved, orderWith, pathTo, threadsOf, treeOf } from '../lib/threads'
import { useReorder } from '../lib/useReorder'
import { useStored } from '../lib/useStored'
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
  /** A new thread under this one. Missing when the server keeps all threads on one level. */
  onNewUnder?(chat: Chat): void
  /** Memory, instructions, skills and the model. */
  onSettings?(): void
  /** What can be done with a chat besides opening and renaming it. */
  actionsOf(chat: Chat): MenuItem[]
  /** Opens the window with the name, look and purpose of a thread. */
  onEdit(chat: Chat): void
  /** All threads on the list in a new order, from top to bottom. */
  onArrange(ids: string[]): void
  /** The server and settings at the bottom of the sidebar. */
  foot: ReactNode
}

type Menu = { x: number; y: number; keyboard: boolean; id: string; opener: HTMLElement | null }
type Tip = { title: string; text: string; top: number; left: number }

/** Deeper threads are not moved in any further, so that their names stay readable in a narrow panel. They say what they hang under instead. */
const DEEPEST = 4

/** Background and frame of the open chat and, while working, a light running along the frame. */
const mark = <span className="mark"><i /></span>

/** The one agent with its main chat on top, and side threads below. */
export function Sidebar({ open, narrow, chats, main, active, busy, doing, onToggle, onSearch, onWorkflows, onConnections, onOpen, onNew, onNewUnder, onSettings, actionsOf, onEdit, onArrange, foot }: Props) {
  const wide = open || narrow
  const { name, role, color } = useAgent(LEAD)
  const tree = useMemo(() => treeOf(chats), [chats])
  const archive = useMemo(() => treeOf(chats, true), [chats])
  const archived = threadsOf(chats, true).length
  const arrange = (group: string[]) => onArrange(orderWith(tree, group))
  const { held, of } = useReorder((id) => besides(tree, id), arrange)
  const [folded, setFolded] = useStored<string[]>('meldbot.foldedThreads', [])
  const fold = (id: string, closed: boolean) => setFolded((now) => [...now.filter((one) => one !== id && chats.some((chat) => chat.id === one)), ...(closed ? [id] : [])])
  // A chat that has just been opened, e.g. from the search, shows its place in the tree.
  const [shown, setShown] = useState(active)
  if (shown !== active) {
    setShown(active)
    const path = active ? pathTo(chats, active) : []
    if (folded.some((id) => path.includes(id))) setFolded(folded.filter((id) => !path.includes(id)))
  }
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
    const row = target.closest<HTMLElement>('[data-chat]') ?? target.closest('.thread-line')?.querySelector<HTMLElement>('[data-chat]')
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

  function branch({ chat, children }: Branch, depth: number, group: string[], under?: Chat) {
    const { id } = chat
    const working = busy.includes(id)
    const closed = children.length > 0 && folded.includes(id)
    const inside = closed ? below({ children }) : []
    const news = inside.some(({ unread }) => unread)
    const hold = chat.archived ? undefined : of(id, group)
    const icon = <span className="thread-seat"><ThreadIcon look={chat} size={depth > 0 ? 28 : 36} />{(chat.unread || (news && !wide)) && <Dot ring />}</span>
    const holds = inside.some((one) => one.id === active) || undefined
    const said = working ? t('Writing…') : lastLine(chat) || chat.goal || t('Nothing said yet')
    return (
      <li
        key={id}
        {...hold}
        data-nested={depth > 0 || undefined}
        data-deepest={depth > DEEPEST || undefined}
        style={{ ...hold?.style, '--deep': Math.min(depth, DEEPEST) } as CSSProperties}
      >
        <div
          className="thread-line"
          data-parent={(wide && children.length > 0) || undefined}
          onKeyDown={(event: KeyboardEvent) => {
            if (!wide || children.length === 0 || event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
            event.preventDefault()
            fold(id, event.key === 'ArrowLeft')
          }}
        >
          {wide ? (
            <Row {...common(chat, chat.title)} data-holds={holds} className="thread-row" lead={<>{mark}{icon}</>}>
              <span className="thread-text" data-unread={chat.unread || undefined}>
                <span className="thread-top">
                  <strong title={chat.title}>{chat.title}</strong>
                  {chat.updatedAt > 0 && <time>{when(chat.updatedAt, { short: true })}</time>}
                </span>
                <small>{under && depth > DEEPEST && <span className="thread-under">{t('in: {title}', { title: under.title })} · </span>}{said}</small>
              </span>
            </Row>
          ) : (
            <Press className="tile" {...common(chat, chat.title)} data-holds={holds} {...hover(chat.title, lastLine(chat))}>
              {mark}
              {icon}
            </Press>
          )}
          {wide && onNewUnder && !chat.archived && <Round className="thread-add" size="tiny" icon="add" label={t('New thread under: {title}', { title: chat.title })} hint={t('New thread under this one')} onPress={() => onNewUnder(chat)} />}
          {wide && children.length > 0 && (
            <Press className="thread-fold" label={[t('Threads under: {title}', { title: chat.title }), news && t('New reply')].filter(Boolean).join(', ')} aria-expanded={!closed} onPress={() => fold(id, !closed)}>
              {closed && <small>{inside.length}</small>}
              <Icon name="chevronDown" size={14} />
              {news && <Dot ring />}
            </Press>
          )}
        </div>
        {children.length > 0 && !closed && <ul>{children.map((child) => branch(child, depth + 1, children.map(({ chat }) => chat.id), chat))}</ul>}
      </li>
    )
  }
  const branches = (tree: Branch[]) => <ul>{tree.map((one) => branch(one, 0, tree.map(({ chat }) => chat.id)))}</ul>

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
    const ids = chat.archived ? [] : besides(tree, id)
    const at = ids.indexOf(id)
    const items: MenuItem[] = [
      { label: t('Open'), icon: 'chat', run: () => choose(id) },
      ...(chat.main ? [] : [{ label: t('Name, icon and purpose'), icon: 'edit' as const, run: () => onEdit(chat) }]),
      ...(at < 0 ? [] : [
        { label: t('Move up'), icon: 'up' as const, stay: true, off: at === 0, run: () => arrange(moved(ids, id, at - 1)) },
        { label: t('Move down'), icon: 'down' as const, stay: true, off: at === ids.length - 1, run: () => arrange(moved(ids, id, at + 1)) },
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
  const old = archived > 0 && wide && (
    <section className="threads" data-archived="">
      <Press className="threads-fold" aria-expanded={unfolded} onPress={() => unfold(!unfolded)}>
        <Icon name="archive" size={14} />
        <span>{t('Archived')}</span>
        <small>{archived}</small>
        <Icon name="chevronDown" size={14} />
      </Press>
      {unfolded && branches(archive)}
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
        {tree.length === 0 && wide && <p className="threads-empty">{t('Threads are for matters you come back to, like the stock market or a trip. Each has its own purpose and stays here.')}</p>}
        {tree.length > 0 && <section className="threads" data-dragging={held ? true : undefined}>{branches(tree)}</section>}
        {old}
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
