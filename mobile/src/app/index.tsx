import addIcon from '@expo/material-symbols/add.xml'
import { router, Stack, useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { SectionList, StyleSheet, View } from 'react-native'
import { LEAD, useAgents } from '../../../src/lib/agents'
import type { Chat } from '../../../src/types'
import { chatsOf, useConversations } from '../chats'
import type { HeldAction } from '../held-types'
import { Icon } from '../Icon'
import { Label } from '../Label'
import { AgentRow, ChatRow } from '../Rows'
import { colors, hasGlass, isIOS } from '../theme'

type Item = { id: string; chat?: Chat }
/** Sekcja bez tytułu to zwykła lista. */
type Section = { key: string; title?: string; data: Item[] }

/** Jeden wiersz na agenta, szef pierwszy. Wszystkie rozmowy znajduje szukanie. */
export default function List() {
  const agents = useAgents()
  const { chats, replying, working, open, askRemove, actionsOf } = useConversations()
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLocaleLowerCase('pl')
  const has = (...texts: string[]) => texts.some((text) => text.toLocaleLowerCase('pl').includes(wanted))

  // Na liście żadna rozmowa nie jest otwarta, więc odpowiedź, która teraz przyjdzie, będzie nieprzeczytana.
  useFocusEffect(useCallback(() => open(null), []))

  const team = Object.keys(agents).sort((a, b) => Number(b === LEAD) - Number(a === LEAD))
  const sections: Section[] = searching || wanted
    ? [
        { key: 'agenci', title: 'Agenci', data: wanted ? team.filter((id) => has(agents[id].name, agents[id].role)).map((id) => ({ id })) : [] },
        {
          key: 'rozmowy',
          title: 'Rozmowy',
          data: chats
            .filter((chat) => !wanted || has(chat.title, ...chat.messages.map(({ text }) => text)))
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .map((chat) => ({ id: chat.id, chat })),
        },
      ].filter(({ data }) => data.length > 0)
    : [{ key: 'zespol', data: team.map((id) => ({ id })) }]

  const agentActions = useCallback((id: string, any: boolean): HeldAction[] => [
    { title: 'Nowa rozmowa', symbol: 'square.and.pencil', onPress: () => router.push({ pathname: '/chat', params: { agent: id } }) },
    ...(any ? [{ title: 'Poprzednie rozmowy', symbol: 'clock', onPress: () => router.push({ pathname: '/history', params: { agent: id } }) } as const] : []),
  ], [])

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
        renderSectionHeader={({ section: { title } }) =>
          title ? <Label kind="subheadline" muted accessibilityRole="header" style={styles.section}>{title}</Label> : null}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Icon name="search" size={34} color={colors.muted} />
            <Label kind="title3">{wanted ? 'Brak wyników' : 'Brak rozmów'}</Label>
          </View>
        }
        renderItem={({ item: { id, chat } }) => {
          if (chat) return <ChatRow chat={chat} working={replying.includes(id)} onRemove={askRemove} actionsOf={actionsOf} />
          const own = chatsOf(chats, agents, id)
          return <AgentRow id={id} chat={own[0]} unread={own.some(({ unread }) => unread)} working={working.includes(id)} actionsOf={agentActions} />
        }}
      />
      <Stack.Screen options={{ headerSearchBarOptions: search }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon={isIOS ? 'plus' : addIcon} accessibilityLabel="Nowa rozmowa" onPress={() => router.push('/agents')} />
      </Stack.Toolbar>
    </>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.paper },
  content: { paddingVertical: 8 },
  section: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 6 },
  empty: { alignItems: 'center', gap: 10, paddingHorizontal: 32, paddingTop: 48 },
})
