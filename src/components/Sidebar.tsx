import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { t } from '../i18n'
import { type AgentId, LEAD, useAgents } from '../lib/agents'
import {
  addGroup, editGroup, type Group, type Layout, LOOSE, looseLast, move, moveGroup, placeOf, removeGroup, type Section, sectionsOf, shift, shiftGroup, togglePin,
} from '../lib/layout'
import { newId } from '../lib/ids'
import { type Drag, type Dragged, useDrag } from '../lib/useDrag'
import { useFlow } from '../lib/useFlow'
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
  /** Missing when the server has no workflows. */
  onWorkflows?(): void
  /** Missing when the server has no connected apps. */
  onConnections?(): void
  chats: Chat[]
  latest: ReadonlyMap<AgentId, Chat>
  /** Agent of the open chat. */
  agent: AgentId
  /** The order of agents and the groups, shared by all devices. */
  layout: Layout
  onLayout(edit: (layout: Layout) => Layout): void
  busy: string[]
  /** Agents busy with a task from the lead. */
  helping: AgentId[]
  onToggle(open: boolean): void
  /** The agent's last chat, or a new one if there has been none. */
  onAgent(id: AgentId): void
  onNew(id: AgentId): void
  /** Missing when agents cannot be created, changed or removed here. */
  onCreate?(): void
  onEdit?(id: AgentId): void
  onDelete?(id: AgentId): void
  /** The server and settings at the bottom of the sidebar. */
  foot: ReactNode
}

type Menu = {
  x: number
  y: number
  keyboard: boolean
  /** Missing means an empty spot in the panel. */
  item: Dragged | null
  view: 'list' | 'move' | 'name'
}
type Tip = { agent?: AgentId; title: string; text: string; top: number; left: number }

/** Pins from before the shared layout were saved only on the device. */
const OLD_PINS = 'meldbot.pinnedAgents'
const FACES = 4
const STACK = 3
const SETTLE = 400
/** Background and frame of the open chat and, while working, a light running along the frame. */
const mark = <span className="mark"><i /></span>

const groupId = () => `g-${newId()}`

const itemOf = (target: Element): Dragged | null => {
  const { agent, head } = target.closest<HTMLElement>('[data-agent], [data-head]')?.dataset ?? {}
  if (agent) return { kind: 'agent', id: agent }
  return head ? { kind: 'group', id: head } : null
}

/** Pinned agents and groups: the same sections, only pinned ones have larger tiles. Chats are in a separate search window. */
export function Sidebar(props: Props) {
  const { open, narrow, chats, latest, agent, onLayout, busy, helping } = props
  const { onSearch, onWorkflows, onConnections, onToggle, onAgent, onNew, onCreate, onEdit, onDelete, foot } = props
  const agents = useAgents()
  const layout = looseLast(props.layout)
  const change = (edit: Parameters<typeof onLayout>[0]) => onLayout((now) => edit(looseLast(now)))
  useEffect(() => {
    try {
      const old: unknown = JSON.parse(localStorage.getItem(OLD_PINS) ?? 'null')
      localStorage.removeItem(OLD_PINS)
      const ids = Array.isArray(old) ? old.filter((id) => id !== LEAD) : []
      if (ids.length > 0) change((now) => ids.reduce<Layout>((all, id) => (all.pinned.includes(id) ? all : move(all, id, 'pinned')), now))
    } catch {
      // A damaged or unavailable record: agents can be pinned again.
    }
  }, [])

  const [tip, setTip] = useState<Tip | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const root = useRef<HTMLElement>(null)
  /** After the menu closes, focus returns to this element, even if it ended up elsewhere in the list. */
  const back = useRef<{ item: Dragged | null; opener: Element | null }>(null)
  const wide = open || narrow

  /** A group that was just made of two agents and is waiting for a name. */
  const fresh = useRef<string>(null)
  const turned = useRef({ id: '', at: 0 })

  const { drag, start } = useDrag(
    root,
    ({ kind, id }, { place, before, onto }) => {
      if (kind === 'group') return change((now) => moveGroup(now, id, before))
      if (!onto) return change((now) => move(now, id, place, before))
      const group = groupId()
      fresh.current = group
      change((now) => move(addGroup(now, group, t('New group'), onto), id, group))
    },
    (target, x, y) => openMenu(target, x, y, false),
  )
  const spot = drag?.spot
  const held = drag?.kind === 'agent' ? drag.id : undefined
  /** While dragging, the list shows right away how it will look. */
  const shown =
    !drag || !spot || spot.into ? layout : held ? move(layout, held, spot.place, spot.before) : moveGroup(layout, drag.id, spot.before)
  useFlow(root, drag, wide, shown)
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
  /** Whose menu is open. */
  const marked = (id: string) => menu?.item?.id === id || undefined

  function openMenu(target: Element, x: number, y: number, keyboard: boolean) {
    if (drag || !target.closest('nav')) return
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
    const find = (kind: string, id = '') => root.current!.querySelector<HTMLElement>(`[data-${kind}="${CSS.escape(id)}"]:not([inert] *)`)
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

  const agentStates = useMemo(() => {
    const busySet = new Set(busy)
    const helpingSet = new Set(helping)
    const states = new Map<AgentId, { unread: boolean; working: boolean }>()
    for (const id of helpingSet) states.set(id, { unread: false, working: true })
    for (const chat of chats) {
      const id = agents[chat.agent ?? LEAD] ? (chat.agent ?? LEAD) : LEAD
      const current = states.get(id)
      const unread = Boolean(chat.unread)
      const working = busySet.has(chat.id)
      if (!unread && !working) continue
      if (current) {
        if (unread) current.unread = true
        if (working) current.working = true
      } else {
        states.set(id, { unread, working })
      }
    }
    return states
  }, [chats, agents, busy, helping])

  /** The agent's state gathered from all its chats. */
  const stateOf = (id: AgentId) => agentStates.get(id) ?? { unread: false, working: false }
  /** The color of the light and whether it runs. */
  const workStyle = (id: AgentId | undefined, working: boolean) => ({
    'data-working': working || undefined,
    style: id ? ({ '--agent-color': agents[id].color } as CSSProperties) : undefined,
  })
  const topic = (id: AgentId) => latest.get(id)?.title || t('New chat')
  const member = (id: AgentId, size: number) => {
    const { unread, working } = stateOf(id)
    return {
      label: [agents[id].name, wide && agents[id].role, wide && topic(id), working && t('Working'), unread && t('New reply')].filter(Boolean).join(', '),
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

  const crew = ({ id: place, agents: ids, group }: Section) => {
    const stack = group && !wide ? fewOf(group, STACK).map((one) => one.id) : []
    return ids.map((id) => {
      const at = stack.indexOf(id)
      const common = {
        ...workStyle(id, stateOf(id).working),
        'data-agent': id,
        'data-menu': marked(id),
        label: member(id, 0).label,
        'aria-current': agent === id ? ('true' as const) : undefined,
        onPress: ({ timeStamp }: MouseEvent) => {
          if (wide || turned.current.id !== place || timeStamp - turned.current.at > SETTLE) choose(id)
        },
      }
      return (
        <li
          key={id}
          data-flow={id}
          data-spare={(stack.length > 0 && at < 0) || undefined}
          style={stack.length > 0 ? ({ '--at': at < 0 ? stack.length - 1 : at } as CSSProperties) : undefined}
          data-held={held === id || undefined}
          data-onto={(held && spot?.onto === id) || undefined}
        >
          {wide && place === 'pinned' ? (
            <Press className="home" {...common}>{mark}{tileContent(id)}</Press>
          ) : wide ? (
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
  }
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

  /** A few faces from the group, always including someone who is working. */
  const fewOf = (group: Group, count: number) => {
    const states = group.agents.map((id) => ({ id, ...stateOf(id) }))
    const rest = states.slice(count - 1)
    return [...states.slice(0, count - 1), ...(rest.length > 0 ? [rest.find((one) => one.working) ?? rest[0]] : [])]
  }
  const facesOf = (group: Group, size: number) => {
    const few = fewOf(group, FACES)
    return (
      <span className="faces">
        {few.map((one) => <LiveAvatar key={one.id} size={size} agent={one.id} />)}
        {few.length === 0 && <Icon name="group" />}
      </span>
    )
  }

  const headOf = (group: Group) => {
    const { id, name, collapsed } = group
    const states = group.agents.map(stateOf)
    const unread = collapsed && states.some((one) => one.unread)
    const working = collapsed ? group.agents.find((_, index) => states[index].working) : undefined
    const names = group.agents.map((one) => agents[one].name).join(', ') || t('Empty group')
    const common = {
      ...workStyle(working ?? group.agents.at(0), Boolean(working)),
      'data-head': id,
      'data-menu': marked(id),
      // A folded group shows that the open chat is inside.
      'data-current': (collapsed && group.agents.includes(agent)) || undefined,
      label: [t('Group {name}', { name }), working && t('someone is working'), unread && t('new reply')].filter(Boolean).join(', '),
      'aria-expanded': !collapsed,
      onPress: ({ timeStamp }: MouseEvent) => {
        turned.current = { id, at: timeStamp }
        setTip(null)
        change((now) => editGroup(now, id, { collapsed: !collapsed }))
      },
    }
    return (
      <Press className={wide ? 'group-head' : 'tile group-tile'} {...common} {...(wide ? {} : hover({ title: name, text: names }))}>
        {mark}
        {wide ? <><span>{name}</span><Icon name="chevronDown" size={14} /></> : <i className="grip" />}
        {collapsed && (wide || group.agents.length === 0) && facesOf(group, 24)}
        {!wide && group.agents.length > STACK && <small className="more">+{group.agents.length - STACK}</small>}
        {unread && <Dot ring />}
      </Press>
    )
  }

  const section = (one: Section) => {
    const { id, agents: members, group } = one
    const folded = group?.collapsed
    // The empty pinned section and the empty default group show only while dragging (styles.css).
    const empty = members.length === 0 && (id === 'pinned' || !(held && placeOf(layout, held) === id))
    return (
      <section
        key={id}
        className="crew-section"
        data-place={id}
        data-group={group && ''}
        data-grid={wide && id === 'pinned' ? '' : undefined}
        data-empty={members.length === 0 ? '' : undefined}
        data-flow={id}
        style={group && !wide ? ({ '--stack': Math.min(Math.max(members.length, 1), STACK) } as CSSProperties) : undefined}
        data-held={drag?.id === id || undefined}
        data-into={(held && spot?.place === id && (group || spot.into)) || undefined}
      >
        <i className="group-back" />
        {group && headOf(group)}
        {(!wide || !folded) && members.length > 0 && <ul className="crew-list" inert={folded || undefined}>{crew(one)}</ul>}
        {!folded && empty && (group || (wide && id === 'pinned')) && (
          <p className="hole">{!wide ? <Icon name="add" size={14} /> : group ? t('Drag an agent here') : t('Drop here to pin')}</p>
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
    const target = spot?.onto ? t('New group') : spot?.into ? (layout.groups.find((one) => one.id === spot.place)?.name ?? t('Pinned')) : undefined
    const position = { '--drag-x': `${x + 8}px`, '--drag-y': `${y}px` } as CSSProperties
    if (held && !spot?.into && (spot ? spot.place : placeOf(layout, held)) === 'pinned') {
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
  const create = (icon: IconName, apart?: boolean): MenuItem => ({ label: t('New group'), icon, stay: true, apart, run: show('name') })

  function agentItems(id: AgentId): MenuItem[] {
    const place = placeOf(layout, id)
    const saved = place === 'pinned'
    return [
      { label: t('Open'), icon: 'chat', run: () => choose(id) },
      { label: t('New chat'), icon: 'newChat', run: () => onNew(id) },
      // A collapsed sidebar only shows the order.
      ...(wide
        ? [
            {
              label: saved ? t('Unpin') : t('Pin'),
              icon: saved ? ('unpin' as const) : ('pin' as const),
              run: () => change((now) => togglePin(now, id)),
            },
            { label: t('Move to group'), icon: 'moveToGroup' as const, stay: true, more: true, apart: true, run: show('move') },
            ...steps((step) => shift(layout, id, step), (step) => change((now) => shift(now, id, step))),
          ]
        : []),
      ...(onEdit ? [{ label: t('Agent settings'), icon: 'settings' as const, apart: true, run: () => onEdit(id) }] : []),
      ...(onDelete && agents[id].custom
        ? [{ label: t('Remove agent'), icon: 'remove' as const, danger: true, sure: t('Are you sure? Its chats will go to Meld Bot'), run: () => onDelete(id) }]
        : []),
    ]
  }
  /** They leave the menu open, so you can move by several places. */
  function steps(preview: (step: 1 | -1) => Layout, run: (step: 1 | -1) => void): MenuItem[] {
    return [
      { label: t('Move up'), icon: 'up', stay: true, off: preview(-1) === layout, run: () => run(-1) },
      { label: t('Move down'), icon: 'down', stay: true, off: preview(1) === layout, run: () => run(1) },
    ]
  }
  function moveItems(id: AgentId): MenuItem[] {
    const place = placeOf(layout, id)
    return [
      ...layout.groups.map((group) => ({
        label: group.name, icon: 'group' as const, checked: place === group.id, run: () => change((now) => move(now, id, group.id)),
      })),
      create('addGroup', true),
    ]
  }
  function groupItems({ id, collapsed }: Group): MenuItem[] {
    return [
      ...(id === LOOSE ? [] : [{ label: t('Rename'), icon: 'rename' as const, stay: true, run: show('name') }]),
      {
        label: collapsed ? t('Unfold') : t('Fold'),
        icon: collapsed ? 'chevronDown' : 'chevronUp',
        run: () => change((now) => editGroup(now, id, { collapsed: !collapsed })),
      },
      ...(wide ? steps((step) => shiftGroup(layout, id, step), (step) => change((now) => shiftGroup(now, id, step))) : []),
      ...(id === LOOSE ? [] : [{ label: t('Remove group'), icon: 'remove' as const, apart: true, run: () => change((now) => removeGroup(now, id)) }]),
    ]
  }

  function renderMenu({ x, y, keyboard, item, view }: Menu) {
    const group = item?.kind === 'group' ? layout.groups.find(({ id }) => id === item.id) : undefined
    const id = item?.kind === 'agent' && agents[item.id] ? item.id : undefined
    // The menu's target may have disappeared in the meantime.
    if (item && !group && !id) return null
    const common = { x, y, keyboard, onClose: closeMenu }
    if (view === 'name') {
      const naming = {
        value: group?.name ?? '',
        action: group ? t('Save') : t('Create group'),
        save: (name: string) => {
          const added = groupId()
          if (!item) back.current = { item: { kind: 'group', id: added }, opener: null }
          change((now) => (group ? editGroup(now, group.id, { name }) : addGroup(now, added, name, id)))
        },
      }
      return <ContextMenu key="name" {...common} label={group ? t('Rename group') : t('New group')} items={[]} naming={naming} />
    }
    if (view === 'move' && id) {
      return <ContextMenu key="move" {...common} label={t('Move to group')} items={moveItems(id)} onBack={show('list')} />
    }
    const items = group
      ? groupItems(group)
      : id
        ? agentItems(id)
        : [...(onCreate ? [{ label: t('New agent'), icon: 'newAgent' as const, run: onCreate }] : []), create('addGroup')]
    const label = group ? t('Group {name}', { name: group.name }) : id ? agents[id].name : t('Agents panel')
    return <ContextMenu key={`${x} ${y} ${item?.id}`} {...common} label={label} items={items} />
  }

  /** The plus opens the same menu as the right button on an empty spot. */
  const adding = {
    label: t('Add an agent or a group'),
    hint: t('Add'),
    'aria-haspopup': 'menu' as const,
    'aria-expanded': menu !== null && !menu.item,
    // A second click should close this menu, not close and reopen it.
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
      label={t('Agents panel')}
      hint={t('Agents panel (Ctrl+B)')}
      aria-expanded={open}
      onPress={() => onToggle(!open)}
    />
  )
  const searchButton = <Round kind="floating" size="large" icon="search" label={t('Search')} hint={t('Search chats')} onPress={onSearch} />
  const sections = sectionsOf(shown).map(section)

  return (
    <aside
      className="sidebar"
      data-rail={!wide || undefined}
      data-joining={(spot?.onto || spot?.into) ? '' : undefined}
      id="history"
      aria-label={t('Agents and chats')}
      inert={narrow && !open}
      ref={root}
      onPointerDown={(event) => {
        const target = event.target as Element
        if (!target.closest('nav')) return
        start(event, wide ? itemOf(target) : null)
      }}
      onContextMenu={(event) => {
        const target = event.target as Element
        if (!target.closest('nav')) return
        event.preventDefault()
        openMenu(target, event.clientX, event.clientY, event.button !== 2)
      }}
    >
      {wide ? (
        <>
          {narrow && (
            <div className="sidebar-head">
              {toggle}
              {onWorkflows && <Round kind="floating" size="large" icon="workflow" label={t('Workflows')} onPress={onWorkflows} />}
              {onConnections && <Round kind="floating" size="large" icon="connections" label={t('Connections')} onPress={onConnections} />}
              {searchButton}
            </div>
          )}
          <nav aria-label={t('Agents')} onScroll={() => setTip(null)}>
            {sections}
          </nav>
          <div className="sidebar-foot">
            {foot}
            {onCreate && <Round kind="floating" size="large" icon="newAgent" label={t('New agent')} hint={t('New agent')} onPress={onCreate} />}
          </div>
        </>
      ) : (
        <>
          <nav className="tiles" aria-label={t('Agents')} onScroll={() => setTip(null)}>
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
