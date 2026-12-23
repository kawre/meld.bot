import {
  ArrowDown, ArrowUp, ChevronDown, ChevronUp, FolderInput, FolderMinus, FolderPlus, MessageCircle, PanelLeft, Pencil, Plus, Search,
  Settings2, SlidersHorizontal, SquarePen, Star, Trash2, UserPlus, UsersRound,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { type AgentId, agentOf, LEAD, useAgents } from '../lib/agents'
import {
  addGroup, arrange, editGroup, emptyLayout, type Group, type Layout, move, moveGroup, placeOf, removeGroup, shift, shiftGroup,
} from '../lib/layout'
import { type Drag, type Dragged, useDrag } from '../lib/useDrag'
import { useFlow } from '../lib/useFlow'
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
  latest: ReadonlyMap<AgentId, Chat>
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
const groupId = () => `g-${crypto.randomUUID().slice(0, 8)}`

const itemOf = (target: Element): Dragged | null => {
  const { agent, head } = target.closest<HTMLElement>('[data-agent], [data-head]')?.dataset ?? {}
  if (agent) return { kind: 'agent', id: agent }
  return head ? { kind: 'group', id: head } : null
}

/** Szef z gwiazdką, pod nim zespół i grupy. Rozmowy są w osobnym oknie wyszukiwania. */
export function Sidebar(props: Props) {
  const { open, narrow, chats, latest, agent, busy, helping } = props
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

  /** Grupa, która właśnie powstała z dwóch agentów i czeka na nazwę. */
  const fresh = useRef<string>(null)

  const { drag, start } = useDrag(
    root,
    ({ kind, id }, { place, before, onto }) => {
      if (kind === 'group') return change((now) => moveGroup(now, id, before))
      if (!onto) return change((now) => move(now, id, place, before))
      const group = groupId()
      fresh.current = group
      change((now) => move(addGroup(now, group, 'Nowa grupa', onto), id, group))
    },
    (target, x, y) => openMenu(target, x, y, false),
  )
  const spot = drag?.spot
  const held = drag?.kind === 'agent' ? drag.id : undefined
  /** W trakcie przeciągania lista od razu pokazuje, jak będzie wyglądać. */
  const shown =
    !drag || !spot || spot.into ? layout : held ? move(layout, held, spot.place, spot.before) : moveGroup(layout, drag.id, spot.before)
  useFlow(root, drag, wide)
  useLayoutEffect(() => {
    const id = fresh.current
    const head = id && root.current!.querySelector<HTMLElement>(`[data-head="${id}"]`)
    if (!head) return
    fresh.current = null
    head.scrollIntoView({ block: 'nearest' })
    const nav = head.closest('nav')!
    const { top, right } = nav.getBoundingClientRect()
    const y = top - nav.scrollTop + head.closest<HTMLElement>('section')!.offsetTop
    back.current = { item: { kind: 'group', id }, opener: null }
    setMenu({ x: right + 6, y, keyboard: true, item: { kind: 'group', id }, view: 'name' })
  })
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
  const workStyle = (id?: AgentId) =>
    id ? { 'data-working': true, style: { '--work-color': agents[id].color } as CSSProperties } : {}
  const topic = (id: AgentId) => latest.get(id)?.title || 'Nowa rozmowa'
  const member = (id: AgentId, size: number) => {
    const { unread, working } = stateOf(id)
    return {
      label: [agents[id].name, wide && agents[id].role, wide && topic(id), working && 'Pracuje', unread && 'Nowa odpowiedź'].filter(Boolean).join(', '),
      face: (
        <span className="member-face">
          <LiveAvatar size={size} agent={id} />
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

  const crew = (ids: AgentId[]) =>
    ids.map((id) => {
      const common = {
        ...workStyle(stateOf(id).working ? id : undefined),
        'data-agent': id,
        'data-menu': marked(id),
        'aria-label': member(id, 0).label,
        'aria-current': agent === id ? ('true' as const) : undefined,
        onClick: () => choose(id),
      }
      return (
        <li key={id} data-flow={id} data-held={held === id || undefined} data-onto={(held && spot?.onto === id) || undefined}>
          {wide ? (
            <button {...common}>{rowOf(id)}</button>
          ) : (
            <button className="tile" {...common} {...hover({ agent: id, title: agents[id].name, text: agents[id].role })}>
              {member(id, 44).face}
            </button>
          )}
        </li>
      )
    })
  const rowOf = (id: AgentId) => (
    <>
      {member(id, id === LEAD ? 64 : 40).face}
      <span className="agent-summary">
        <span className="agent-name">
          <strong>{agents[id].name}</strong>
          {agents[id].role && <span className="agent-tag" title={agents[id].role}>{agents[id].role}</span>}
        </span>
        <small title={topic(id)}>{topic(id)}</small>
      </span>
    </>
  )

  /** Kilka twarzy z grupy, a wśród nich zawsze ktoś, kto pracuje. */
  const facesOf = (group: Group, size: number) => {
    const states = group.agents.map((id) => ({ id, ...stateOf(id) }))
    const rest = states.slice(FACES - 1)
    const few = [...states.slice(0, FACES - 1), ...(rest.length > 0 ? [rest.find((one) => one.working) ?? rest[0]] : [])]
    return (
      <span className="faces">
        {few.map((one) => <LiveAvatar key={one.id} size={size} agent={one.id} />)}
        {few.length === 0 && <UsersRound size={16} />}
      </span>
    )
  }

  const groupSection = (group: Group) => {
    const { id, name, collapsed } = group
    const states = group.agents.map(stateOf)
    const unread = collapsed && states.some((one) => one.unread)
    const working = collapsed ? group.agents.find((_, index) => states[index].working) : undefined
    const names = group.agents.map((one) => agents[one].name).join(', ') || 'Pusta grupa'
    const common = {
      ...workStyle(working),
      'data-head': id,
      'data-menu': marked(id),
      // Zwinięta grupa pokazuje, że w środku jest otwarta rozmowa.
      'data-current': (collapsed && group.agents.includes(agent)) || undefined,
      'aria-label': [`Grupa ${name}`, working && 'ktoś pracuje', unread && 'nowa odpowiedź'].filter(Boolean).join(', '),
      'aria-expanded': !collapsed,
      onClick: () => {
        setTip(null)
        change((now) => editGroup(now, id, { collapsed: !collapsed }))
      },
    }
    return (
      <section
        key={id}
        className="crew-section"
        data-place={id}
        data-group=""
        data-flow={id}
        data-held={drag?.id === id || undefined}
        data-into={(held && spot?.into && spot.place === id) || undefined}
      >
        <i className="group-back" />
        <button className={wide ? 'group-head' : 'tile group-tile'} {...common} {...(wide ? {} : hover({ title: name, text: names }))}>
          {wide ? <><span>{name}</span><ChevronDown size={14} /></> : !collapsed && <i className="grip" />}
          {collapsed && facesOf(group, wide ? 24 : 19)}
          {unread && <i className="dot" />}
        </button>
        {!collapsed && group.agents.length > 0 && <ul className="crew-list">{crew(group.agents)}</ul>}
        {!collapsed && group.agents.length === 0 && !(held && placeOf(layout, held) === id) && (
          <p className="hole">{wide ? 'Przeciągnij tu agenta' : <Plus size={15} />}</p>
        )}
      </section>
    )
  }

  const lift = ({ id, kind, x, y }: Drag) => {
    const group = kind === 'group' ? layout.groups.find((one) => one.id === id) : undefined
    const target = spot?.onto ? 'Nowa grupa' : spot?.into ? layout.groups.find((one) => one.id === spot.place)?.name : undefined
    const left = Math.min(Math.max(wide ? 154 : 70, x + 16), Math.max(8, window.innerWidth - 234))
    const top = Math.max(32, Math.min(y, window.innerHeight - 32))
    return (
      <div className="lift" style={{ left, top }} aria-hidden="true">
        {group ? facesOf(group, 26) : member(id, 34).face}
        <span className="lift-label">
          <strong>{group?.name ?? agents[id].name}</strong>
          {target && <small>→ {target}</small>}
        </span>
        {group && <small className="lift-count">{group.agents.length}</small>}
      </div>
    )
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
            { label: 'Przenieś do grupy', icon: <FolderInput size={16} />, stay: true, more: true, apart: true, run: show('move') },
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
          const added = groupId()
          if (!item) back.current = { item: { kind: 'group', id: added }, opener: null }
          change((now) => (group ? editGroup(now, group.id, { name }) : addGroup(now, added, name, id)))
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
  const leadWork = workStyle(stateOf(LEAD).working ? LEAD : undefined)
  const sections = (
    <>
      <section className="crew-section" data-place="main" data-flow="main">
        <ul className="crew-list">{crew(shown.main)}</ul>
      </section>
      {shown.groups.map(groupSection)}
    </>
  )

  return (
    <aside
      className="sidebar"
      data-rail={!wide || undefined}
      data-joining={(spot?.onto || spot?.into) ? '' : undefined}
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
          <button className="home" {...leadWork} data-agent={LEAD} aria-label={member(LEAD, 0).label} aria-current={agent === LEAD ? 'true' : undefined} onClick={() => choose(LEAD)}>
            {rowOf(LEAD)}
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
              {...leadWork}
              data-agent={LEAD}
              aria-label={member(LEAD, 0).label}
              aria-current={agent === LEAD ? 'true' : undefined}
              onClick={() => choose(LEAD)}
              {...hover({ agent: LEAD, title: agents[LEAD].name, text: agents[LEAD].role })}
            >
              {member(LEAD, 44).face}
            </button>
            {sections}
            <button className="icon add" data-flow="add" {...adding}>
              <Plus size={18} />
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
      {drag && lift(drag)}
      {menu && renderMenu(menu)}
    </aside>
  )
}
