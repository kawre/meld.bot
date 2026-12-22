import addIcon from '@expo/material-symbols/add.xml'
import groupIcon from '@expo/material-symbols/create_new_folder.xml'
import { router, Stack, useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { LayoutAnimation, SectionList, StyleSheet, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { LEAD, useAgents } from '../../../src/lib/agents'
import { addGroup, cleanName, editGroup, type Group, move, placeOf, removeGroup } from '../../../src/lib/layout'
import type { Chat } from '../../../src/types'
import { ask } from '../ask'
import { chatsOf, useConversations } from '../chats'
import { useLayout } from '../groups'
import { haptics } from '../haptics'
import { Held } from '../Held'
import type { HeldAction } from '../held-types'
import { Icon } from '../Icon'
import { Label } from '../Label'
import { AgentRow, ChatRow } from '../Rows'
import { colors, hasGlass, isIOS } from '../theme'

type Item = { id: string; chat?: Chat }
/** Sekcja bez tytułu to zwykła lista. */
type Section = { key: string; title?: string; group?: Group; data: Item[] }

const items = (ids: string[]): Item[] => ids.map((id) => ({ id }))

/** Jeden wiersz na agenta: szef, przypięci, zespół i grupy. Wszystkie rozmowy znajduje szukanie. */
export default function List() {
  const agents = useAgents()
  const { chats, replying, working, open, askRemove, actionsOf } = useConversations()
  const [layout, change] = useLayout()
  const still = useReducedMotion()
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLocaleLowerCase('pl')
  const has = (...texts: string[]) => texts.some((text) => text.toLocaleLowerCase('pl').includes(wanted))

  // Na liście żadna rozmowa nie jest otwarta, więc odpowiedź, która teraz przyjdzie, będzie nieprzeczytana.
  useFocusEffect(useCallback(() => open(null), []))

  const mine = (id: string) => {
    const own = chatsOf(chats, agents, id)
    return { chat: own[0], unread: own.some(({ unread }) => unread) }
  }
  const { pinned, main, groups } = layout
  const divided = pinned.length > 0 || groups.length > 0
  const sections: Section[] = searching || wanted
    ? [
        { key: 'agenci', title: 'Agenci', data: wanted ? items(Object.keys(agents).filter((id) => has(agents[id].name, agents[id].role))) : [] },
        {
          key: 'rozmowy',
          title: 'Rozmowy',
          data: chats
            .filter((chat) => !wanted || has(chat.title, ...chat.messages.map(({ text }) => text)))
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .map((chat) => ({ id: chat.id, chat })),
        },
      ].filter(({ data }) => data.length > 0)
    : [
        { key: 'szef', data: items([LEAD]) },
        ...(pinned.length > 0 ? [{ key: 'pinned', title: 'Przypięte', data: items(pinned) }] : []),
        // Bez przypiętych i grup cała lista jest jedna, więc nie potrzebuje nagłówka.
        ...(main.length > 0 ? [{ key: 'main', title: divided ? 'Zespół' : undefined, data: items(main) }] : []),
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
      symbol: 'pencil',
      onPress: () => ask({ title: 'Zmień nazwę', action: 'Zapisz', value: name, onAnswer: (text) => change((now) => editGroup(now, id, { name: cleanName(text) })) }),
    },
    // Agenci wracają do zespołu, więc nic nie ginie i nie ma o co pytać.
    { title: 'Usuń grupę', symbol: 'trash', destructive: true, onPress: () => change((now) => removeGroup(now, id)) },
  ]

  const agentActions = useCallback((id: string, any: boolean): HeldAction[] => {
    const place = placeOf(layout, id)
    const to = (where: string) => () => change((now) => move(now, id, where))
    const actions: HeldAction[] = [
      { title: 'Nowa rozmowa', symbol: 'square.and.pencil', onPress: () => router.push({ pathname: '/chat', params: { agent: id } }) },
    ]
    if (any) actions.push({ title: 'Poprzednie rozmowy', symbol: 'clock', onPress: () => router.push({ pathname: '/history', params: { agent: id } }) })
    // Szef jest zawsze pierwszy, więc nie ma swojego miejsca w układzie.
    if (!place) return actions
    const inGroup = place !== 'pinned' && place !== 'main'
    return [
      ...actions,
      place === 'pinned'
        ? { title: 'Odepnij', symbol: 'pin.slash', onPress: to('main') }
        : { title: 'Przypnij', symbol: 'pin', onPress: to('pinned') },
      {
        title: 'Przenieś do grupy',
        symbol: 'folder',
        items: [
          ...layout.groups.map((group) => ({ title: group.name, checked: group.id === place, onPress: to(group.id) })),
          ...(inGroup ? [{ title: 'Wyjmij z grupy', symbol: 'folder.badge.minus', onPress: to('main') } as const] : []),
          { title: 'Nowa grupa', symbol: 'folder.badge.plus', onPress: () => create(id) },
        ],
      },
    ]
  }, [layout, change, create])

  const search = useMemo(() => {
    const close = () => {
      setSearching(false)
      setQuery('')
    }
    return {
      placeholder: 'Szukaj',
      cancelButtonText: 'Anuluj',
      autoCapitalize: 'none' as const,
      // Od iOS 26 system sam kładzie takie pole na dole ekranu, na szkle.
      placement: hasGlass ? 'integrated' as const : 'stacked' as const,
      hideWhenScrolling: false,
      obscureBackground: false,
      textColor: colors.ink,
      hintTextColor: colors.muted,
      headerIconColor: colors.ink,
      onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) => setQuery(nativeEvent.text),
      onFocus: () => setSearching(true),
      onOpen: () => setSearching(true),
      onCancelButtonPress: close,
      onClose: close,
    }
  }, [])

  return (
    <>
      <SectionList<Item, Section>
        sections={sections}
        keyExtractor={({ id }) => id}
        stickySectionHeadersEnabled={false}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        contentContainerStyle={styles.content}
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
              {fresh && <View style={[styles.dot, { backgroundColor: agents[fresh].color }]} />}
            </Held>
          )
        }}
        renderSectionFooter={({ section: { group } }) =>
          group && !group.collapsed && group.agents.length === 0 ? <Label kind="subheadline" muted style={styles.hole}>Pusta grupa</Label> : null}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Icon name="search" size={34} color={colors.muted} />
            <Label kind="title3">{wanted ? 'Brak wyników' : 'Brak rozmów'}</Label>
          </View>
        }
        renderItem={({ item: { id, chat } }) => {
          if (chat) return <ChatRow chat={chat} working={replying.includes(id)} onRemove={askRemove} actionsOf={actionsOf} />
          return <AgentRow id={id} {...mine(id)} working={working.includes(id)} actionsOf={agentActions} />
        }}
      />
      <Stack.Screen options={{ headerSearchBarOptions: search }} />
      {/* Android nie ma przycisków po lewej na pierwszym ekranie, więc oba są tam po prawej. */}
      {isIOS && (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button icon="folder.badge.plus" accessibilityLabel="Nowa grupa" onPress={() => create()} />
        </Stack.Toolbar>
      )}
      <Stack.Toolbar placement="right">
        {!isIOS && <Stack.Toolbar.Button icon={groupIcon} accessibilityLabel="Nowa grupa" onPress={() => create()} />}
        <Stack.Toolbar.Button icon={isIOS ? 'plus' : addIcon} accessibilityLabel="Nowa rozmowa" onPress={() => router.push('/agents')} />
      </Stack.Toolbar>
    </>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.paper },
  content: { paddingVertical: 8 },
  section: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 6 },
  group: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 48 },
  name: { flexShrink: 1 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  hole: { paddingHorizontal: 20, paddingVertical: 8, opacity: 0.6 },
  empty: { alignItems: 'center', gap: 10, paddingHorizontal: 32, paddingTop: 48 },
})
