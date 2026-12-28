import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback } from 'react'
import { FlatList, StyleSheet } from 'react-native'
import { t } from '../../../src/i18n'
import { LEAD, useAgents } from '../../../src/lib/agents'
import { chatsOf, useConversations } from '../chats'
import { Spinner } from '../ui/Spinner'
import { Empty } from '../ui/Empty'
import { ChatRow, ChatDivider } from '../Rows'
import { colors } from '../theme'

/** All chats with one agent, newest first. */
export default function History() {
  const { agent: wanted = LEAD } = useLocalSearchParams<{ agent?: string }>()
  const agents = useAgents()
  const agent = agents[wanted] ? wanted : LEAD
  const { chats, loaded, inFlight, open, askRemove, actionsOf } = useConversations()
  // As on the main list: no chat is open now.
  useFocusEffect(useCallback(() => open(null), []))
  return (
    <>
      <FlatList
        data={chatsOf(chats, agents, agent)}
        keyExtractor={({ id }) => id}
        contentInsetAdjustmentBehavior="automatic"
        style={styles.list}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={ChatDivider}
        ListEmptyComponent={loaded ? <Empty icon="chats" text={t('No chats')} /> : <Spinner caption size="large" label={t('Loading chats…')} />}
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
