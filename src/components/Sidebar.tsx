import {
  ArrowDown, ArrowUp, ChevronDown, ChevronUp, FolderInput, FolderMinus, FolderPlus, MessageCircle, PanelLeft, Pencil, Pin, PinOff, Plus, Search,
  Settings2, SlidersHorizontal, SquarePen, Star, Trash2, UserPlus, UsersRound,
} from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { type AgentId, agentOf, LEAD, useAgents } from '../lib/agents'
import {
  addGroup, arrange, editGroup, emptyLayout, type Group, type Layout, move, moveGroup, type Place, placeOf, removeGroup, shift, shiftGroup,
} from '../lib/layout'
import { type Dragged, useDrag } from '../lib/useDrag'
import { useStored } from '../lib/useStored'
import type { Chat } from '../types'
import { Avatar } from './Agents'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { LiveAvatar } from './LiveAvatar'

type Props = {
  open: boolean
  narrow: boolean
  onSearch(): void
  chats: Chat[]
  /** Agent otwartej rozmowy. */
  agent: AgentId
  busy: string[]
  /** Agenci zajęci zadaniem od szefa. */
  helping: AgentId[]
  onToggle(open: boolean): void
  /** Ostatnia rozmowa agenta albo nowa, jeśli jeszcze żadnej nie było. */
  onAgent(id: AgentId): void
  /** Nowa rozmowa, domyślnie z bieżącym agentem. */
  onNew(id?: AgentId): void
  /** Brak, gdy agentów nie można tu tworzyć, zmieniać ani usuwać. */
  onCreate?(): void
  onEdit?(id: AgentId): void
  onDelete?(id: AgentId): void
  onSettings(): void
}

type Menu = {
  x: number
  y: number
  keyboard: boolean
  /** Brak oznacza puste miejsce w panelu. */
  item: Dragged | null
  view: 'list' | 'move' | 'name'
}
type Tip = { agent?: AgentId; title: string; text: string; top: number; left: number }

const FACES = 4

const itemOf = (target: Element): Dragged | null => {
  const { agent, head } = target.closest<HTMLElement>('[data-agent], [data-head]')?.dataset ?? {}
  if (agent) return { kind: 'agent', id: agent }
  return head ? { kind: 'group', id: head } : null
}

/** Szef z gwiazdką, pod nim przypięci agenci, zespół i grupy. Rozmowy są w osobnym oknie wyszukiwania. */
export function Sidebar(props: Props) {
  const { open, narrow, chats, agent, busy, helping } = props
  const { onSearch, onToggle, onAgent, onNew, onCreate, onEdit, onDelete, onSettings } = props
  const agents = useAgents()
  const team = Object.keys(agents).filter((id) => id !== LEAD)
  const [saved, save] = useStored<Layout>('meldbot.layout', emptyLayout)
  const layout = arrange(saved, team)
  const change = (edit: (layout: Layout) => Layout) => save((now) => edit(arrange(now, team)))
  const [tip, setTip] = useState<Tip | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const root = useRef<HTMLElement>(null)
  /** Po zamknięciu menu fokus wraca do tego elementu, nawet gdy trafił w inne miejsce listy. */
  const back = useRef<{ item: Dragged | null; opener: Element | null }>(null)
  const wide = open || narrow

  const { drag, start } = useDrag(
    root,
    (item, { place, before }) =>
      change((now) => (item.kind === 'group' ? moveGroup(now, item.id, before) : move(now, item.id, place, before))),
    (target, x, y) => openMenu(target, x, y, false),
  )
  const held = drag?.kind === 'agent' ? drag.id : undefined
  /** Czyje menu jest otwarte. */
  const marked = (id: string) => menu?.item?.id === id || undefined

  function openMenu(target: Element, x: number, y: number, keyboard: boolean) {
    if (drag || !target.closest('nav, .home')) return
    const item = itemOf(target)
    back.current = { item, opener: target.closest('button') }
    setTip(null)
    setMenu({ x, y, keyboard, item, view: 'list' })
  }
  function closeMenu(refocus: boolean) {
    if (!refocus) back.current = null
    setMenu(null)
  }
  useEffect(() => {
    if (menu || !back.current) return
    const { item, opener } = back.current
    back.current = null
    const find = (kind: string, id = '') => root.current!.querySelector<HTMLElement>(`[data-${kind}="${CSS.escape(id)}"]`)
    const place = item?.kind === 'agent' && placeOf(layout, item.id)
    const target =
      item?.kind === 'group' ? find('head', item.id) : item ? (find('agent', item.id) ?? (place && find('head', place))) : opener
    if (target instanceof HTMLElement) target.focus()
  }, [menu])
  useEffect(() => setMenu(null), [wide])

  const hover = (content: Omit<Tip, 'top' | 'left'>) => ({
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse' || menu || drag) return
      const box = event.currentTarget.getBoundingClientRect()
      setTip({ ...content, top: Math.min(box.top, innerHeight - 100), left: box.right + 8 })
    },
    onPointerLeave: () => setTip(null),
  })

  /** Stan agenta zebrany ze wszystkich jego rozmów. */
  const stateOf = (id: AgentId) => {
    const own = chats.filter((chat) => (agents[chat.agent ?? LEAD] ? (chat.agent ?? LEAD) : LEAD) === id)
    return { unread: own.some((chat) => chat.unread), working: helping.includes(id) || own.some((chat) => busy.includes(chat.id)) }
  }
  const member = (id: AgentId, size: number) => {
    const { unread, working } = stateOf(id)
    return {
      label: unread ? `${agents[id].name}, nowa odpowiedź` : agents[id].name,
      face: (
        <span className="member-face">
          <LiveAvatar size={size} agent={id} busy={working} />
          {id === LEAD && <i className="star"><Star size={9} fill="currentColor" strokeWidth={0} /></i>}
          {unread && <i className="dot" />}
        </span>
      ),
    }
  }
  const choose = (id: AgentId) => {
    setTip(null)
    onAgent(id)
  }

  /** Kreska pokazuje, przed kim albo za kim wyląduje przeciągany element. */
  const lineAt = (place: Place, ids: string[], at: number) => {
    if (!drag?.spot || drag.spot.place !== place) return undefined
    const { before } = drag.spot
    if (before === ids[at]) return 'before'
    return at === ids.length - 1 && !(before && ids.includes(before)) ? 'after' : undefined
  }

  const crew = (place: Place, ids: AgentId[]) =>
    ids.map((id, at) => {
      const common = {
        'data-agent': id,
        'data-line': lineAt(place, ids, at),
        'data-held': held === id || undefined,
        'data-menu': marked(id),
        'aria-label': member(id, 0).label,
        'aria-current': agent === id ? ('true' as const) : undefined,
        onClick: () => choose(id),
      }
      return wide ? (
        <li key={id}>
          <button {...common}>
            {member(id, 40).face}
            <span>
              <strong>{agents[id].name}</strong>
              <small>{agents[id].role}</small>
            </span>
          </button>
        </li>
      ) : (
        <li key={id}>
          <button className="tile" {...common} {...hover({ agent: id, title: agents[id].name, text: agents[id].role })}>
            {member(id, 46).face}
          </button>
        </li>
      )
    })

  /** Sekcja listy: miejsce, w które można upuścić agenta. */
  const section = (place: Place, ids: AgentId[], head: ReactNode, empty: ReactNode, group?: Group) => {
    const groupIds = layout.groups.map(({ id }) => id)
    return (
      <section
        key={place}
        className="crew-section"
        data-place={place}
        data-group={group?.id}
        data-over={held && drag?.spot?.place === place ? (group?.collapsed || ids.length === 0 ? 'into' : 'between') : undefined}
        data-held={(group && drag?.id === group.id) || undefined}
        data-line={group && drag?.kind === 'group' ? lineAt('', groupIds, groupIds.indexOf(group.id)) : undefined}
      >
        {head}
        {!group?.collapsed && (ids.length > 0 ? <ul className="crew-list">{crew(place, ids)}</ul> : empty)}
      </section>
    )
  }
  /** Puste miejsce widać tylko wtedy, gdy jest co w nie upuścić. */
  const hole = (icon: ReactNode, text: string) => held && <p className="hole">{wide ? text : icon}</p>

  const groupSection = (group: Group) => {
    const { id, name, collapsed } = group
    const states = group.agents.map((one) => ({ id: one, ...stateOf(one) }))
    const unread = states.some((one) => one.unread)
    const working = states.some((one) => one.working)
    // Zwinięta grupa pokazuje kilka twarzy, a wśród nich zawsze kogoś, kto pracuje.
    const rest = states.slice(FACES - 1)
    const shown = [...states.slice(0, FACES - 1), ...(rest.length > 0 ? [rest.find((one) => one.working) ?? rest[0]] : [])]
    const faces = (size: number) => (
      <span className="faces">
        {shown.map((one) => <LiveAvatar key={one.id} size={size} agent={one.id} busy={one.working} />)}
      </span>
    )
    const label = [`Grupa ${name}`, collapsed && working && 'ktoś pracuje', collapsed && unread && 'nowa odpowiedź'].filter(Boolean).join(', ')
    const common = {
      'data-head': id,
      'data-menu': marked(id),
      'aria-label': label,
      'aria-expanded': !collapsed,
      onClick: () => {
        setTip(null)
        change((now) => editGroup(now, id, { collapsed: !collapsed }))
      },
    }
    const names = group.agents.map((one) => agents[one].name).join(', ') || 'Pusta grupa'
    const head = wide ? (
      <button className="group-head" {...common}>
        <span>{name}</span>
        <ChevronDown size={14} />
        {collapsed && faces(24)}
        {collapsed && unread && <i className="dot" />}
      </button>
    ) : (
      <button className={collapsed ? 'tile' : 'tile group-top'} {...common} {...hover({ title: name, text: names })}>
        {!collapsed ? <ChevronUp size={15} /> : shown.length > 0 ? faces(21) : <UsersRound size={17} />}
        {collapsed && unread && <i className="dot" />}
      </button>
    )
    return section(id, group.agents, head, <p className="hole">{wide ? 'Pusta grupa' : <UsersRound size={16} />}</p>, group)
  }

  const show = (view: Menu['view']) => () => setMenu((now) => now && { ...now, view, keyboard: true })
  const create = (icon: ReactNode, apart?: boolean): MenuItem => ({ label: 'Nowa grupa', icon, stay: true, apart, run: show('name') })

  function agentItems(id: AgentId): MenuItem[] {
    const place = placeOf(layout, id)
    return [
      { label: 'Otwórz', icon: <MessageCircle size={16} />, run: () => choose(id) },
      { label: 'Nowa rozmowa', icon: <SquarePen size={16} />, run: () => onNew(id) },
      ...(place
        ? [
            place === 'pinned'
              ? { label: 'Odepnij', icon: <PinOff size={16} />, apart: true, run: () => change((now) => move(now, id, 'main')) }
              : { label: 'Przypnij', icon: <Pin size={16} />, apart: true, run: () => change((now) => move(now, id, 'pinned')) },
            { label: 'Przenieś do grupy', icon: <FolderInput size={16} />, stay: true, more: true, run: show('move') },
            ...steps((step) => shift(layout, id, step), (step) => change((now) => shift(now, id, step))),
          ]
        : []),
      ...(onEdit ? [{ label: 'Ustawienia agenta', icon: <SlidersHorizontal size={16} />, apart: true, run: () => onEdit(id) }] : []),
      ...(onDelete && agents[id].custom
        ? [{ label: 'Usuń agenta', icon: <Trash2 size={16} />, danger: true, sure: 'Na pewno? Jego rozmowy przejmie Meld Bot', run: () => onDelete(id) }]
        : []),
    ]
  }
  /** Zostawiają menu otwarte, żeby dało się przejść o kilka miejsc. */
  function steps(preview: (step: 1 | -1) => Layout, run: (step: 1 | -1) => void): MenuItem[] {
    return [
      { label: 'Przesuń wyżej', icon: <ArrowUp size={16} />, stay: true, off: preview(-1) === layout, run: () => run(-1) },
      { label: 'Przesuń niżej', icon: <ArrowDown size={16} />, stay: true, off: preview(1) === layout, run: () => run(1) },
    ]
  }
  function moveItems(id: AgentId): MenuItem[] {
    const place = placeOf(layout, id)
    return [
      ...layout.groups.map((group) => ({
        label: group.name, icon: <UsersRound size={16} />, checked: place === group.id, run: () => change((now) => move(now, id, group.id)),
      })),
      ...(layout.groups.some((group) => group.id === place)
        ? [{ label: 'Wyjmij z grupy', icon: <FolderMinus size={16} />, apart: true, run: () => change((now) => move(now, id, 'main')) }]
        : []),
      create(<FolderPlus size={16} />, layout.groups.length > 0 && !layout.groups.some((group) => group.id === place)),
    ]
  }
  function groupItems({ id, collapsed }: Group): MenuItem[] {
    return [
      { label: 'Zmień nazwę', icon: <Pencil size={16} />, stay: true, run: show('name') },
      {
        label: collapsed ? 'Rozwiń' : 'Zwiń',
        icon: collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />,
        run: () => change((now) => editGroup(now, id, { collapsed: !collapsed })),
      },
      ...steps((step) => shiftGroup(layout, id, step), (step) => change((now) => shiftGroup(now, id, step))),
      { label: 'Usuń grupę', icon: <Trash2 size={16} />, apart: true, run: () => change((now) => removeGroup(now, id)) },
    ]
  }

  function renderMenu({ x, y, keyboard, item, view }: Menu) {
    const group = item?.kind === 'group' ? layout.groups.find(({ id }) => id === item.id) : undefined
    const id = item?.kind === 'agent' && agents[item.id] ? item.id : undefined
    // Cel menu mógł w międzyczasie zniknąć.
    if (item && !group && !id) return null
    const common = { x, y, keyboard, onClose: closeMenu }
    if (view === 'name') {
      const naming = {
        value: group?.name ?? '',
        action: group ? 'Zapisz' : 'Utwórz grupę',
        save: (name: string) => {
          const fresh = `g-${crypto.randomUUID().slice(0, 8)}`
          if (!item) back.current = { item: { kind: 'group', id: fresh }, opener: null }
          change((now) => (group ? editGroup(now, group.id, { name }) : addGroup(now, fresh, name, id)))
        },
      }
      return <ContextMenu key="name" {...common} label={group ? 'Zmień nazwę grupy' : 'Nowa grupa'} items={[]} naming={naming} />
    }
    if (view === 'move' && id) {
      return <ContextMenu key="move" {...common} label="Przenieś do grupy" items={moveItems(id)} onBack={show('list')} />
    }
    const items = group
      ? groupItems(group)
      : id
        ? agentItems(id)
        : [...(onCreate ? [{ label: 'Nowy agent', icon: <UserPlus size={16} />, run: onCreate }] : []), create(<FolderPlus size={16} />)]
    const label = group ? `Grupa ${group.name}` : id ? agents[id].name : 'Panel agentów'
    return <ContextMenu key={`${x} ${y} ${item?.id}`} {...common} label={label} items={items} />
  }

  /** Plus otwiera to samo menu, co prawy przycisk na pustym miejscu. */
  const adding = {
    'aria-label': 'Dodaj agenta albo grupę',
    title: 'Dodaj',
    'aria-haspopup': 'menu' as const,
    'aria-expanded': menu !== null && !menu.item,
    // Drugie kliknięcie ma zamknąć to menu, a nie zamknąć i otworzyć od nowa.
    onPointerDown: (event: PointerEvent) => menu && !menu.item && event.stopPropagation(),
    onClick: ({ currentTarget, detail }: MouseEvent<HTMLElement>) => {
      if (menu) return closeMenu(true)
      const { left, bottom } = currentTarget.getBoundingClientRect()
      openMenu(currentTarget, left, bottom + 4, detail === 0)
    },
  }

  const toggle = (
    <button
      className="icon outlined"
      aria-label="Panel agentów"
      title="Panel agentów (Ctrl+B)"
      aria-expanded={open}
      onClick={() => onToggle(!open)}
    >
      <PanelLeft size={17} />
    </button>
  )
  const searchButton = (
    <button className="icon outlined" aria-label="Szukaj" title="Szukaj rozmów" onClick={onSearch}>
      <Search size={16} />
    </button>
  )
  const newButton = (
    <button className="icon outlined" aria-label="Nowa rozmowa" title={`Nowa rozmowa: ${agentOf(agents, agent).name}`} onClick={() => { setTip(null); onNew() }}>
      <SquarePen size={16} />
    </button>
  )
  const sections = (
    <>
      {(layout.pinned.length > 0 || held) &&
        section('pinned', layout.pinned, wide && <h2>Przypięte</h2>, hole(<Pin size={16} />, 'Upuść, aby przypiąć'))}
      {section(
        'main',
        layout.main,
        wide && (
          <div className="section">
            <h2>Zespół</h2>
            <button className="icon outlined" {...adding}>
              <Plus size={17} />
            </button>
          </div>
        ),
        hole(<UsersRound size={16} />, 'Upuść poza grupą'),
      )}
      {layout.groups.map(groupSection)}
    </>
  )

  return (
    <aside
      className="sidebar"
      id="history"
      aria-label="Agenci i rozmowy"
      inert={narrow && !open}
      ref={root}
      onPointerDown={(event) => {
        const target = event.target as Element
        if (!target.closest('nav, .home')) return
        const item = itemOf(target)
        start(event, item?.id === LEAD ? null : item)
      }}
      onContextMenu={(event) => {
        const target = event.target as Element
        if (!target.closest('nav, .home')) return
        event.preventDefault()
        openMenu(target, event.clientX, event.clientY, event.button !== 2)
      }}
    >
      {wide ? (
        <>
          {narrow && (
            <div className="sidebar-head">
              {toggle}
              {searchButton}
            </div>
          )}
          <button className="home" data-agent={LEAD} aria-label={member(LEAD, 0).label} aria-current={agent === LEAD ? 'true' : undefined} onClick={() => choose(LEAD)}>
            {member(LEAD, 64).face}
            {agents[LEAD].name}
          </button>
          <nav aria-label="Agenci" onScroll={() => setTip(null)}>
            {sections}
          </nav>
          <div className="sidebar-foot">
            <button className="account" onClick={onSettings}>
              <span className="icon outlined">
                <Settings2 size={16} />
              </span>
              Ustawienia
            </button>
            {newButton}
          </div>
        </>
      ) : (
        <>
          <nav className="tiles" aria-label="Agenci" onScroll={() => setTip(null)}>
            <button
              className="tile"
              data-agent={LEAD}
              aria-label={member(LEAD, 0).label}
              aria-current={agent === LEAD ? 'true' : undefined}
              onClick={() => choose(LEAD)}
              {...hover({ agent: LEAD, title: agents[LEAD].name, text: agents[LEAD].role })}
            >
              {member(LEAD, 46).face}
            </button>
            {sections}
            <button className="tile" {...adding}>
              <span className="roster-new">
                <Plus size={17} />
              </span>
            </button>
          </nav>
          {newButton}
          <button className="icon outlined" aria-label="Ustawienia" title="Ustawienia" onClick={onSettings}>
            <Settings2 size={16} />
          </button>
        </>
      )}

      {tip && !drag && !menu && (
        <div className="tip" style={{ top: tip.top, left: tip.left }} aria-hidden="true">
          <strong>
            {tip.agent && <Avatar size={18} agent={tip.agent} />}
            <span>{tip.title}</span>
          </strong>
          <p>{tip.text}</p>
        </div>
      )}
      {drag && (
        <div className="ghost" style={{ left: drag.x + 12, top: drag.y + 10 }} aria-hidden="true">
          {held && <Avatar size={26} agent={held} />}
          {held ? agents[held]?.name : layout.groups.find(({ id }) => id === drag.id)?.name}
        </div>
      )}
      {menu && renderMenu(menu)}
    </aside>
  )
}
