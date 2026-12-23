import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { type AgentId, LEAD, useAgents } from '../lib/agents'
import {
  addGroup, editGroup, type Group, type Layout, move, moveGroup, placeOf, removeGroup, shift, shiftGroup,
} from '../lib/layout'
import { type Drag, type Dragged, useDrag } from '../lib/useDrag'
import { useFlow } from '../lib/useFlow'
import { useStored } from '../lib/useStored'

import type { Chat } from '../types'
import { Dot } from '../ui/Dot'
import { Icon, type IconName } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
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
  /** Kolejność agentów i grupy, wspólne dla wszystkich urządzeń. */
  layout: Layout
  onLayout(edit: (layout: Layout) => Layout): void
  busy: string[]
  /** Agenci zajęci zadaniem od szefa. */
  helping: AgentId[]
  onToggle(open: boolean): void
  /** Ostatnia rozmowa agenta albo nowa, jeśli jeszcze żadnej nie było. */
  onAgent(id: AgentId): void
  onNew(id: AgentId): void
  /** Brak, gdy agentów nie można tu tworzyć, zmieniać ani usuwać. */
  onCreate?(): void
  onEdit?(id: AgentId): void
  onDelete?(id: AgentId): void
  /** Serwer i ustawienia na dole paska. */
  foot: ReactNode
}

type Menu = {
  x: number
  y: number
  keyboard: boolean
  /** Brak oznacza puste miejsce w panelu. */
  item: Dragged | null
  view: 'list' | 'move' | 'name' | 'pins'
}
type Tip = { agent?: AgentId; title: string; text: string; top: number; left: number }

const FACES = 4
/** Tło i ramka otwartej rozmowy, a w trakcie pracy krążące po ramce światło. */
const mark = <span className="mark"><i /></span>

const groupId = () => `g-${crypto.randomUUID().slice(0, 8)}`

const itemOf = (target: Element): Dragged | null => {
  const { agent, head } = target.closest<HTMLElement>('[data-agent], [data-head]')?.dataset ?? {}
  if (agent) return { kind: 'agent', id: agent }
  return head ? { kind: 'group', id: head } : null
}

/** Szef z gwiazdką, pod nim zespół i grupy. Rozmowy są w osobnym oknie wyszukiwania. */
export function Sidebar(props: Props) {
  const { open, narrow, chats, latest, agent, layout, onLayout: change, busy, helping } = props
  const { onSearch, onToggle, onAgent, onNew, onCreate, onEdit, onDelete, foot } = props
  const agents = useAgents()
  const [pins, setPins] = useStored<AgentId[]>('meldbot.pinnedAgents', [])
  // Starszy zapis pomijał szefa, który zawsze był pierwszy.
  const pinned = [...new Set((pins.includes(LEAD) ? pins : [LEAD, ...pins]).filter((id) => Object.hasOwn(agents, id)))]
  const placePin = (id: AgentId, index = pinned.length) => pinned.filter((one) => one !== id).toSpliced(index, 0, id)
  const togglePin = (id: AgentId) => setPins((current) =>
    current.includes(id) ? current.filter((one) => one !== id) : [...current, id])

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
    ({ kind, id }, { place, before, onto, pin, pinIndex }) => {
      if (pin) return setPins(placePin(id, pinIndex))
      if (pin === false) {
        setPins((current) => current.filter((one) => one !== id))
        if (place && placeOf(layout, id) !== place) change((now) => move(now, id, place))
        return
      }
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
  const movingPin = held && pinned.includes(held) ? held : undefined
  const tiles = movingPin && spot?.pin ? placePin(movingPin, spot.pinIndex) : pinned
  /** W trakcie przeciągania lista od razu pokazuje, jak będzie wyglądać. */
  const shown =
    !drag || !spot || spot.into || spot.pin !== undefined ? layout : held ? move(layout, held, spot.place, spot.before) : moveGroup(layout, drag.id, spot.before)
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
  /** Kolor światła i to, czy krąży. */
  const workStyle = (id: AgentId | undefined, working: boolean) => ({
    'data-working': working || undefined,
    style: id ? ({ '--agent-color': agents[id].color } as CSSProperties) : undefined,
  })
  const topic = (id: AgentId) => latest.get(id)?.title || 'Nowa rozmowa'
  const member = (id: AgentId, size: number) => {
    const { unread, working } = stateOf(id)
    return {
      label: [agents[id].name, wide && agents[id].role, wide && topic(id), working && 'Pracuje', unread && 'Nowa odpowiedź'].filter(Boolean).join(', '),
      face: (
        <span className="member-face">
          <LiveAvatar size={size} agent={id} />
          {id === LEAD && <i className="star"><Icon name="star" size={9} /></i>}
          {unread && <Dot ring />}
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
        ...workStyle(id, stateOf(id).working),
        'data-agent': id,
        'data-menu': marked(id),
        label: member(id, 0).label,
        'aria-current': agent === id ? ('true' as const) : undefined,
        onPress: () => choose(id),
      }
      return (
        <li key={id} data-flow={id} data-held={held === id || undefined} data-onto={(held && spot?.onto === id) || undefined}>
          {wide ? (
            <Row {...common} selected={agent === id} lead={<>{mark}{faceOf(id)}</>}>{summaryOf(id)}</Row>
          ) : (
            <Press className="tile" {...common} {...hover({ agent: id, title: agents[id].name, text: agents[id].role })}>
              {mark}
              {member(id, 44).face}
            </Press>
          )}
        </li>
      )
    })
  const faceOf = (id: AgentId) => member(id, 40).face
  const summaryOf = (id: AgentId) => (
      <span className="agent-summary">
        <span className="agent-name">
          <strong>{agents[id].name}</strong>
          {agents[id].role && <span className="agent-tag" title={agents[id].role}>{agents[id].role}</span>}
        </span>
        <small title={topic(id)}>{topic(id)}</small>
      </span>
  )

  /** Kilka twarzy z grupy, a wśród nich zawsze ktoś, kto pracuje. */
  const facesOf = (group: Group, size: number) => {
    const states = group.agents.map((id) => ({ id, ...stateOf(id) }))
    const rest = states.slice(FACES - 1)
    const few = [...states.slice(0, FACES - 1), ...(rest.length > 0 ? [rest.find((one) => one.working) ?? rest[0]] : [])]
    return (
      <span className="faces">
        {few.map((one) => <LiveAvatar key={one.id} size={size} agent={one.id} />)}
        {few.length === 0 && <Icon name="group" />}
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
      ...workStyle(working ?? group.agents.at(0), Boolean(working)),
      'data-head': id,
      'data-menu': marked(id),
      // Zwinięta grupa pokazuje, że w środku jest otwarta rozmowa.
      'data-current': (collapsed && group.agents.includes(agent)) || undefined,
      label: [`Grupa ${name}`, working && 'ktoś pracuje', unread && 'nowa odpowiedź'].filter(Boolean).join(', '),
      'aria-expanded': !collapsed,
      onPress: () => {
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
        <Press className={wide ? 'group-head' : 'tile group-tile'} {...common} {...(wide ? {} : hover({ title: name, text: names }))}>
          {mark}
          {wide ? <><span>{name}</span><Icon name="chevronDown" size={14} /></> : !collapsed && <i className="grip" />}
          {collapsed && facesOf(group, wide ? 24 : 20)}
          {unread && <Dot ring />}
        </Press>
        {!collapsed && group.agents.length > 0 && <ul className="crew-list">{crew(group.agents)}</ul>}
        {!collapsed && group.agents.length === 0 && !(held && placeOf(layout, held) === id) && (
          <p className="hole">{wide ? 'Przeciągnij tu agenta' : <Icon name="add" size={14} />}</p>
        )}
      </section>
    )
  }

  const tileContent = (id: AgentId) => (
    <>
      {member(id, 56).face}
      <strong title={agents[id].name}>{agents[id].name}</strong>
      <span className="agent-tag" title={agents[id].role || topic(id)}>{agents[id].role || topic(id)}</span>
    </>
  )

  const lift = ({ id, kind, x, y }: Drag) => {
    const group = kind === 'group' ? layout.groups.find((one) => one.id === id) : undefined
    const target = spot?.pin !== undefined ? (spot.pin ? 'Przypnij' : 'Odepnij')
      : spot?.onto ? 'Nowa grupa' : spot?.into ? layout.groups.find((one) => one.id === spot.place)?.name : undefined
    const position = { '--drag-x': `${x + 8}px`, '--drag-y': `${y}px` } as CSSProperties
    if (wide && (movingPin || spot?.pin)) {
      return <div className="lift home pin-lift" style={position} aria-hidden="true">{tileContent(id)}</div>
    }
    return (
      <div className="lift" style={position} aria-hidden="true">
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
  const create = (icon: IconName, apart?: boolean): MenuItem => ({ label: 'Nowa grupa', icon, stay: true, apart, run: show('name') })

  function agentItems(id: AgentId): MenuItem[] {
    const place = placeOf(layout, id)
    const saved = pinned.includes(id)
    return [
      { label: 'Otwórz', icon: 'chat', run: () => choose(id) },
      { label: 'Nowa rozmowa', icon: 'newChat', run: () => onNew(id) },
      ...(id === LEAD ? [{
        label: 'Przypnij agentów', icon: 'pin' as const, stay: true, more: true, run: show('pins'),
      }] : [{
        label: saved ? 'Odepnij' : 'Przypnij',
        icon: saved ? 'unpin' as const : 'pin' as const,
        run: () => togglePin(id),
      }]),
      ...(wide && place
        ? [
            { label: 'Przenieś do grupy', icon: 'moveToGroup' as const, stay: true, more: true, apart: true, run: show('move') },
            ...steps((step) => shift(layout, id, step), (step) => change((now) => shift(now, id, step))),
          ]
        : []),
      ...(onEdit ? [{ label: 'Ustawienia agenta', icon: 'settings' as const, apart: true, run: () => onEdit(id) }] : []),
      ...(onDelete && agents[id].custom
        ? [{ label: 'Usuń agenta', icon: 'remove' as const, danger: true, sure: 'Na pewno? Jego rozmowy przejmie Meld Bot', run: () => onDelete(id) }]
        : []),
    ]
  }
  /** Zostawiają menu otwarte, żeby dało się przejść o kilka miejsc. */
  function steps(preview: (step: 1 | -1) => Layout, run: (step: 1 | -1) => void): MenuItem[] {
    return [
      { label: 'Przesuń wyżej', icon: 'up', stay: true, off: preview(-1) === layout, run: () => run(-1) },
      { label: 'Przesuń niżej', icon: 'down', stay: true, off: preview(1) === layout, run: () => run(1) },
    ]
  }
  function moveItems(id: AgentId): MenuItem[] {
    const place = placeOf(layout, id)
    return [
      ...layout.groups.map((group) => ({
        label: group.name, icon: 'group' as const, checked: place === group.id, run: () => change((now) => move(now, id, group.id)),
      })),
      ...(layout.groups.some((group) => group.id === place)
        ? [{ label: 'Wyjmij z grupy', icon: 'leaveGroup' as const, apart: true, run: () => change((now) => move(now, id, 'main')) }]
        : []),
      create('addGroup', layout.groups.length > 0 && !layout.groups.some((group) => group.id === place)),
    ]
  }
  function groupItems({ id, collapsed }: Group): MenuItem[] {
    return [
      { label: 'Zmień nazwę', icon: 'rename', stay: true, run: show('name') },
      {
        label: collapsed ? 'Rozwiń' : 'Zwiń',
        icon: collapsed ? 'chevronDown' : 'chevronUp',
        run: () => change((now) => editGroup(now, id, { collapsed: !collapsed })),
      },
      ...(wide ? steps((step) => shiftGroup(layout, id, step), (step) => change((now) => shiftGroup(now, id, step))) : []),
      { label: 'Usuń grupę', icon: 'remove' as const, apart: true, run: () => change((now) => removeGroup(now, id)) },
    ]
  }

  function renderMenu({ x, y, keyboard, item, view }: Menu) {
    const group = item?.kind === 'group' ? layout.groups.find(({ id }) => id === item.id) : undefined
    const id = item?.kind === 'agent' && agents[item.id] ? item.id : undefined
    // Cel menu mógł w międzyczasie zniknąć.
    if (item && !group && !id) return null
    const common = { x, y, keyboard, onClose: closeMenu }
    if (view === 'pins') {
      const items: MenuItem[] = Object.keys(agents).filter((id) => id !== LEAD).map((id) => ({
        id,
        label: agents[id].name,
        icon: 'pin',
        multiple: true,
        checked: pinned.includes(id),
        stay: true,
        run: () => togglePin(id),
      }))
      return <ContextMenu key="pins" {...common} label="Przypnij agentów" items={items} onBack={show('list')} />
    }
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
        : [...(onCreate ? [{ label: 'Nowy agent', icon: 'newAgent' as const, run: onCreate }] : []), create('addGroup')]
    const label = group ? `Grupa ${group.name}` : id ? agents[id].name : 'Panel agentów'
    return <ContextMenu key={`${x} ${y} ${item?.id}`} {...common} label={label} items={items} />
  }

  /** Plus otwiera to samo menu, co prawy przycisk na pustym miejscu. */
  const adding = {
    label: 'Dodaj agenta albo grupę',
    hint: 'Dodaj',
    'aria-haspopup': 'menu' as const,
    'aria-expanded': menu !== null && !menu.item,
    // Drugie kliknięcie ma zamknąć to menu, a nie zamknąć i otworzyć od nowa.
    onPointerDown: (event: PointerEvent) => menu && !menu.item && event.stopPropagation(),
    onPress: ({ currentTarget, detail }: MouseEvent<HTMLElement>) => {
      if (menu) return closeMenu(true)
      const { left, bottom } = currentTarget.getBoundingClientRect()
      openMenu(currentTarget, left, bottom + 4, detail === 0)
    },
  }

  const toggle = (
    <Round
      kind="floating"
      size="large"
      icon="panel"
      label="Panel agentów"
      hint="Panel agentów (Ctrl+B)"
      aria-expanded={open}
      onPress={() => onToggle(!open)}
    />
  )
  const searchButton = <Round kind="floating" size="large" icon="search" label="Szukaj" hint="Szukaj rozmów" onPress={onSearch} />
  // Przypięcia są lokalne. Zachowaj oryginalną kolejność i grupy do chwili odpięcia.
  const visible = (ids: AgentId[]) => wide ? ids.filter((id) => !pinned.includes(id)) : ids
  const sections = (
    <>
      <section className="crew-section" data-place="main" data-flow="main">
        <ul className="crew-list">{crew(visible(shown.main))}</ul>
      </section>
      {shown.groups.map((group) => {
        const members = visible(group.agents)
        return groupSection({ ...group, agents: members })
      })}
    </>
  )

  return (
    <aside
      className="sidebar"
      data-pin-drop={spot?.pin}
      data-rail={!wide || undefined}
      data-joining={(spot?.onto || spot?.into) ? '' : undefined}
      id="history"
      aria-label="Agenci i rozmowy"
      inert={narrow && !open}
      ref={root}
      onPointerDown={(event) => {
        const target = event.target as Element
        if (!target.closest('nav, .home')) return
        start(event, wide ? itemOf(target) : null)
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
          <div className="pinned-agents" role="group" aria-label="Przypięci agenci">
            {tiles.map((id) => {
              const { label } = member(id, 0)
              return (
                <Press
                  key={id}
                  className="home"
                  data-held={movingPin === id || undefined}
                  {...workStyle(id, stateOf(id).working)}
                  data-agent={id}
                  data-menu={marked(id)}
                  label={label}
                  aria-current={agent === id ? 'true' : undefined}
                  onPress={() => choose(id)}
                >
                  {mark}
                  {tileContent(id)}
                </Press>
              )
            })}
          </div>
          <nav aria-label="Agenci" onScroll={() => setTip(null)}>
            {sections}
          </nav>
          <div className="sidebar-foot">
            {foot}
          </div>
        </>
      ) : (
        <>
          <nav className="tiles" aria-label="Agenci" onScroll={() => setTip(null)}>
            <Press
              className="tile"
              {...workStyle(LEAD, stateOf(LEAD).working)}
              data-agent={LEAD}
              label={member(LEAD, 0).label}
              aria-current={agent === LEAD ? 'true' : undefined}
              onPress={() => choose(LEAD)}
              {...hover({ agent: LEAD, title: agents[LEAD].name, text: agents[LEAD].role })}
            >
              {mark}
              {member(LEAD, 44).face}
            </Press>
            {sections}
            <Round kind="floating" size="large" icon="add" data-flow="add" {...adding} />
          </nav>
          {foot}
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
