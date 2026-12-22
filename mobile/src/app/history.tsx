import editIcon from '@expo/material-symbols/edit_square.xml'
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback } from 'react'
import { FlatList, StyleSheet } from 'react-native'
import { LEAD, useAgents } from '../../../src/lib/agents'
import { chatsOf, useConversations } from '../chats'
import { Label } from '../Label'
import { ChatRow } from '../Rows'
import { colors, isIOS } from '../theme'

/** Wszystkie rozmowy z jednym agentem, od najnowszej. */
export default function History() {
  const { agent: wanted = LEAD } = useLocalSearchParams<{ agent?: string }>()
  const agents = useAgents()
  const agent = agents[wanted] ? wanted : LEAD
  const { chats, replying, open, askRemove, actionsOf } = useConversations()
  // Tak jak na głównej liście: żadna rozmowa nie jest teraz otwarta.
  useFocusEffect(useCallback(() => open(null), []))
  return (
    <>
      <FlatList
        data={chatsOf(chats, agents, agent)}
        keyExtractor={({ id }) => id}
        contentInsetAdjustmentBehavior="automatic"
        style={styles.list}
        contentContainerStyle={styles.content}
        ListEmptyComponent={<Label muted style={styles.empty}>Brak rozmów</Label>}
        renderItem={({ item }) => <ChatRow chat={item} working={replying.includes(item.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
      <Stack.Screen options={{ title: agents[agent].name }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={isIOS ? 'square.and.pencil' : editIcon}
          accessibilityLabel="Nowa rozmowa"
          onPress={() => router.push({ pathname: '/chat', params: { agent } })}
        />
      </Stack.Toolbar>
    </>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.paper },
  content: { paddingVertical: 8 },
  empty: { marginTop: 48, textAlign: 'center' },
})
