import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback } from 'react'
import { FlatList, StyleSheet } from 'react-native'
import { LEAD, useAgents } from '../../../src/lib/agents'
import { chatsOf, useConversations } from '../chats'
import { Empty } from '../ui/Empty'
import { ChatRow } from '../Rows'
import { colors } from '../theme'

/** Wszystkie rozmowy z jednym agentem, od najnowszej. */
export default function History() {
  const { agent: wanted = LEAD } = useLocalSearchParams<{ agent?: string }>()
  const agents = useAgents()
  const agent = agents[wanted] ? wanted : LEAD
  const { chats, inFlight, open, askRemove, actionsOf } = useConversations()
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
        ListEmptyComponent={<Empty icon="chats" text="Brak rozmów" />}
        renderItem={({ item }) => <ChatRow chat={item} working={inFlight.includes(item.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
      <Stack.Screen options={{ title: agents[agent].name }} />
    </>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.paper },
  content: { paddingVertical: 8 },
})
