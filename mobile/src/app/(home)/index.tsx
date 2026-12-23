import { router } from 'expo-router'
import { useCallback } from 'react'
import { LayoutAnimation, SectionList, StyleSheet } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { LEAD, useAgents } from '../../../../src/lib/agents'
import { addGroup, cleanName, editGroup, type Group, move, placeOf, removeGroup } from '../../../../src/lib/layout'
import { ask } from '../../ask'
import { chatsOf, useConversations } from '../../chats'
import { haptics } from '../../haptics'
import { Held } from '../../ui/Held'
import { Dot } from '../../ui/Dot'
import type { HeldAction } from '../../ui/held-types'
import { Icon } from '../../ui/Icon'
import { Label } from '../../ui/Label'
import { Bar } from '../../ui/Bar'
import { Page, usePageList } from '../../ui/Page'
import { Round } from '../../ui/Round'
import { AgentRow } from '../../Rows'
import { colors } from '../../theme'

type Item = { id: string }
/** Sekcja bez tytułu to zwykła lista. */
type Section = { key: string; title?: string; group?: Group; data: Item[] }

const items = (ids: string[]): Item[] => ids.map((id) => ({ id }))

/** Jeden wiersz na agenta: szef, zespół i grupy. Wszystkie rozmowy są w drugiej zakładce. */
export default function List() {
  const agents = useAgents()
  const { chats, working, arranged: [layout, change] } = useConversations()
  const still = useReducedMotion()
  const list = usePageList()

  const mine = (id: string) => {
    const own = chatsOf(chats, agents, id)
    return { chat: own[0], unread: own.some(({ unread }) => unread) }
  }
  const { main, groups } = layout
  const sections: Section[] = [
    { key: 'szef', data: items([LEAD]) },
    // Bez grup cała lista jest jedna, więc nie potrzebuje nagłówka.
    ...(main.length > 0 ? [{ key: 'main', title: groups.length > 0 ? 'Zespół' : undefined, data: items(main) }] : []),
    ...groups.map((group) => ({ key: group.id, title: group.name, group, data: group.collapsed ? [] : items(group.agents) })),
  ]

  const create = useCallback((agent?: string) => {
    ask({
      title: 'Nowa grupa',
      action: 'Utwórz',
      onAnswer: (name) => change((now) => addGroup(now, `g-${Date.now().toString(36)}`, name, agent)),
    })
  }, [change])
  const fold = ({ id, collapsed }: Group) => {
    haptics.chosen()
    if (!still) LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'))
    change((now) => editGroup(now, id, { collapsed: !collapsed }))
  }
  const groupActions = ({ id, name }: Group): HeldAction[] => [
    {
      title: 'Zmień nazwę',
      icon: 'rename',
      onPress: () => ask({ title: 'Zmień nazwę', action: 'Zapisz', value: name, onAnswer: (text) => change((now) => editGroup(now, id, { name: cleanName(text) })) }),
    },
    // Agenci wracają do zespołu, więc nic nie ginie i nie ma o co pytać.
    { title: 'Usuń grupę', icon: 'remove', destructive: true, onPress: () => change((now) => removeGroup(now, id)) },
  ]

  const agentActions = useCallback((id: string, any: boolean): HeldAction[] => {
    const place = placeOf(layout, id)
    const to = (where: string) => () => change((now) => move(now, id, where))
    const actions: HeldAction[] = [
      { title: 'Nowa rozmowa', icon: 'newChat', onPress: () => router.push({ pathname: '/chat', params: { agent: id } }) },
    ]
    if (any) actions.push({ title: 'Poprzednie rozmowy', icon: 'clock', onPress: () => router.push({ pathname: '/history', params: { agent: id } }) })
    // Szef jest zawsze pierwszy, więc nie ma swojego miejsca w układzie.
    if (!place) return actions
    const inGroup = place !== 'main'
    return [
      ...actions,
      {
        title: 'Przenieś do grupy',
        icon: 'moveToGroup',
        items: [
          ...layout.groups.map((group) => ({ title: group.name, checked: group.id === place, onPress: to(group.id) })),
          ...(inGroup ? [{ title: 'Wyjmij z grupy', icon: 'leaveGroup', onPress: to('main') } as const] : []),
          { title: 'Nowa grupa', icon: 'addGroup', onPress: () => create(id) },
        ],
      },
    ]
  }, [layout, change, create])

  return (
    <Page
      bar={
        <Bar
          title="Agenci"
          left={<Round icon="addGroup" label="Nowa grupa" onPress={() => create()} />}
          right={<Round icon="newChat" label="Nowa rozmowa" onPress={() => router.push('/agents')} />}
        />
      }
    >
      <SectionList<Item, Section>
        {...list}
        sections={sections}
        keyExtractor={({ id }) => id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section: { title, group } }) => {
          if (!title) return null
          if (!group) return <Label kind="subheadline" muted accessibilityRole="header" style={styles.section}>{title}</Label>
          const fresh = group.collapsed && group.agents.find((id) => mine(id).unread)
          return (
            <Held
              style={[styles.section, styles.group]}
              actions={groupActions(group)}
              onPress={() => fold(group)}
              expanded={!group.collapsed}
              label={[title, 'grupa', fresh && 'nowa odpowiedź'].filter(Boolean).join(', ')}
            >
              <Label kind="subheadline" muted numberOfLines={1} style={styles.name}>{title}</Label>
              <Icon name={group.collapsed ? 'chevronRight' : 'chevronDown'} size={12} color={colors.muted} />
              {fresh && <Dot color={agents[fresh].color} />}
            </Held>
          )
        }}
        renderSectionFooter={({ section: { group } }) =>
          group && !group.collapsed && group.agents.length === 0 ? <Label kind="subheadline" muted style={styles.hole}>Pusta grupa</Label> : null}
        renderItem={({ item: { id } }) => <AgentRow id={id} {...mine(id)} working={working.includes(id)} actionsOf={agentActions} />}
      />
    </Page>
  )
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 6 },
  group: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 48 },
  name: { flexShrink: 1 },
  hole: { paddingHorizontal: 20, paddingVertical: 8, opacity: 0.6 },
})
