import editIcon from '@expo/material-symbols/edit_square.xml'
import { router, Stack, useFocusEffect } from 'expo-router'
import { memo, useCallback, useMemo, useState } from 'react'
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { LEAD, useAgent, useAgents } from '../../../src/lib/agents'
import type { Chat } from '../../../src/types'
import { useConversations } from '../chats'
import { Face } from '../Face'
import { Held } from '../Held'
import type { HeldAction } from '../held-types'
import { Icon } from '../Icon'
import { Label } from '../Label'
import { preview, when } from '../summary'
import { Swipe } from '../Swipe'
import { colors, isIOS } from '../theme'

/** Lista jak w Wiadomościach: agenci przypięci na górze, pod nimi rozmowy. */
export default function List() {
  const agents = useAgents()
  const { chats, replying, working, open, start, askRemove, actionsOf } = useConversations()
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const has = (...texts: string[]) => texts.some((text) => text.toLowerCase().includes(wanted))

  // Na liście żadna rozmowa nie jest otwarta, więc odpowiedź, która teraz przyjdzie, będzie nieprzeczytana.
  useFocusEffect(useCallback(() => open(null), []))

  const pinned = Object.entries(agents).filter(([, { name, role }]) => has(name, role))
  const found = chats
    .filter((chat) => has(chat.title, ...(wanted ? chat.messages.map(({ text }) => text) : [])))
    .sort((a, b) => b.updatedAt - a.updatedAt)

  const search = useMemo(() => ({
    placeholder: 'Szukaj',
    cancelButtonText: 'Anuluj',
    autoCapitalize: 'none' as const,
    textColor: colors.ink,
    hintTextColor: colors.muted,
    headerIconColor: colors.ink,
    onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) => setQuery(nativeEvent.text),
    onCancelButtonPress: () => setQuery(''),
    onClose: () => setQuery(''),
  }), [])

  return (
    <>
      <FlatList
        data={found}
        keyExtractor={({ id }) => id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.pins}>
            {pinned.map(([id]) => (
              <Pin
                key={id}
                agent={id}
                working={working.includes(id)}
                onPress={() => {
                  start(id)
                  router.push('/chat')
                }}
              />
            ))}
          </View>
        }
        ListEmptyComponent={
          wanted && pinned.length > 0 ? undefined : (
            <View style={styles.empty}>
              {wanted ? <Icon name="search" size={34} color={colors.muted} /> : null}
              <Label kind={wanted ? 'title3' : 'subheadline'} muted={!wanted} style={styles.center}>
                {wanted ? 'Brak wyników' : 'Tu pojawią się Twoje rozmowy z telefonu.'}
              </Label>
            </View>
          )
        }
        renderItem={({ item }) => <Row chat={item} working={replying.includes(item.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
      <Stack.Screen options={{ headerSearchBarOptions: search }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={isIOS ? 'square.and.pencil' : editIcon}
          accessibilityLabel="Nowa rozmowa"
          onPress={() => router.push('/agents')}
        />
      </Stack.Toolbar>
    </>
  )
}

function Pin({ agent, working, onPress }: { agent: string; working: boolean; onPress(): void }) {
  const { name, role, color } = useAgent(agent)
  const { fontScale } = useWindowDimensions()
  const columns = fontScale > 1.8 ? 2 : fontScale > 1.3 ? 3 : 4
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${role}${working ? ', pracuje' : ''}`}
      accessibilityHint="Zaczyna nową rozmowę"
      style={({ pressed }) => [styles.pin, { width: `${100 / columns}%` }, pressed && styles.dimmed]}
      onPress={onPress}
    >
      <Face agent={agent} size={72} />
      <Label kind="footnote" numberOfLines={1} style={styles.pinName}>{name}</Label>
      <Label kind="caption1" muted numberOfLines={1} style={working && { color }}>{working ? 'pracuje…' : role}</Label>
    </Pressable>
  )
}

type RowProps = { chat: Chat; working: boolean; onRemove(chat: Chat): void; actionsOf(chat: Chat): HeldAction[] }

const Row = memo(function Row({ chat, working, onRemove, actionsOf }: RowProps) {
  const { name, color } = useAgent(chat.agent ?? LEAD)
  const last = working ? 'pracuje…' : preview(chat)
  const time = when(chat.updatedAt)
  return (
    <Swipe onDelete={() => onRemove(chat)}>
      <Held
        href={{ pathname: '/chat', params: { id: chat.id } }}
        style={styles.row}
        label={[chat.unread && 'Nieprzeczytana', chat.title, name, time, last].filter(Boolean).join(', ')}
        actions={actionsOf(chat)}
      >
        <View style={[styles.dot, chat.unread && { backgroundColor: color }]} />
        <Face agent={chat.agent} size={50} />
        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Label kind="headline" numberOfLines={1} style={styles.title}>{chat.title}</Label>
            <Label kind="subheadline" muted>{time}</Label>
            {isIOS && <Icon name="chevronRight" size={12} color={colors.muted} />}
          </View>
          <Label kind="subheadline" muted numberOfLines={2} style={working && { color }}>{last}</Label>
        </View>
      </Held>
    </Swipe>
  )
})

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.paper },
  content: { paddingBottom: 24 },
  pins: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingTop: 8, paddingBottom: 12, rowGap: 14 },
  pin: { alignItems: 'center', paddingHorizontal: 4 },
  pinName: { marginTop: 4 },
  dimmed: { opacity: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.paper },
  dot: { width: 10, height: 10, marginHorizontal: 5, borderRadius: 5 },
  rowBody: {
    flex: 1,
    alignSelf: 'stretch',
    minHeight: 81,
    marginLeft: 10,
    paddingRight: 16,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.edge,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1 },
  empty: { alignItems: 'center', gap: 10, paddingHorizontal: 32, paddingTop: 48 },
  center: { textAlign: 'center' },
})
