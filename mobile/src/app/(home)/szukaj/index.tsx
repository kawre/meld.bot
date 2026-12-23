import { Stack, useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useRef, useState } from 'react'
import { SectionList, StyleSheet } from 'react-native'
import type { SearchBarCommands } from 'react-native-screens'
import { useAgents } from '../../../../../src/lib/agents'
import type { Chat } from '../../../../../src/types'
import { chatsOf, useConversations } from '../../../chats'
import { Empty } from '../../../Empty'
import { Label } from '../../../Label'
import { AgentRow, ChatRow } from '../../../Rows'
import { colors } from '../../../theme'

type Item = { id: string; chat?: Chat }

const noActions = () => []

/** Szuka w nazwach i rolach agentów oraz w całej treści rozmów. */
export default function Search() {
  const agents = useAgents()
  const { chats, inFlight, working, askRemove, actionsOf } = useConversations()
  const [query, setQuery] = useState('')
  const field = useRef<SearchBarCommands>(null)
  const wanted = query.trim().toLocaleLowerCase('pl')
  const has = (...texts: string[]) => texts.some((text) => text.toLocaleLowerCase('pl').includes(wanted))
  // Od razu można pisać; po powrocie z rozmowy wyniki zostają i klawiatura ich nie zasłania.
  useFocusEffect(useCallback(() => {
    if (!wanted) field.current?.focus()
  }, []))

  const sections: { key: string; title: string; data: Item[] }[] = !wanted ? [] : [
    { key: 'agenci', title: 'Agenci', data: Object.keys(agents).filter((id) => has(agents[id].name, agents[id].role)).map((id) => ({ id })) },
    {
      key: 'rozmowy',
      title: 'Rozmowy',
      data: chats
        .filter((chat) => has(chat.title, ...chat.messages.map(({ text }) => text)))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((chat) => ({ id: chat.id, chat })),
    },
  ].filter(({ data }) => data.length > 0)

  const search = useMemo(() => ({
    ref: field,
    placeholder: 'Szukaj',
    cancelButtonText: 'Anuluj',
    autoCapitalize: 'none' as const,
    // U góry, bo dół ekranu zajmuje pasek.
    placement: 'stacked' as const,
    hideWhenScrolling: false,
    obscureBackground: false,
    textColor: colors.ink,
    hintTextColor: colors.muted,
    headerIconColor: colors.ink,
    onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) => setQuery(nativeEvent.text),
    onCancelButtonPress: () => setQuery(''),
    onClose: () => setQuery(''),
  }), [])

  return (
    <>
      <SectionList
        sections={sections}
        keyExtractor={({ id }) => id}
        stickySectionHeadersEnabled={false}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        contentContainerStyle={styles.content}
        renderSectionHeader={({ section: { title } }) => <Label kind="subheadline" muted accessibilityRole="header" style={styles.section}>{title}</Label>}
        ListEmptyComponent={<Empty icon="search" text={wanted ? 'Brak wyników' : 'Znajdź agenta albo rozmowę'} />}
        renderItem={({ item: { id, chat } }) => {
          if (chat) return <ChatRow chat={chat} working={inFlight.includes(id)} onRemove={askRemove} actionsOf={actionsOf} />
          const own = chatsOf(chats, agents, id)
          return <AgentRow id={id} chat={own[0]} unread={own.some(({ unread }) => unread)} working={working.includes(id)} actionsOf={noActions} />
        }}
      />
      <Stack.Screen options={{ headerSearchBarOptions: search }} />
    </>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.paper },
  content: { paddingVertical: 8 },
  section: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 6 },
})
