import addIcon from '@expo/material-symbols/add.xml'
import { router, Stack } from 'expo-router'
import { FlatList, StyleSheet } from 'react-native'
import { useConversations } from '../../../chats'
import { Empty } from '../../../Empty'
import { ChatRow } from '../../../Rows'
import { colors, isIOS } from '../../../theme'

/** Rozmowy ze wszystkimi agentami, od najnowszej. */
export default function Chats() {
  const { chats, inFlight, askRemove, actionsOf } = useConversations()
  return (
    <>
      <FlatList
        data={[...chats].sort((a, b) => b.updatedAt - a.updatedAt)}
        keyExtractor={({ id }) => id}
        contentInsetAdjustmentBehavior="automatic"
        style={styles.list}
        contentContainerStyle={styles.content}
        ListEmptyComponent={<Empty icon="chats" text="Brak rozmów" />}
        renderItem={({ item }) => <ChatRow chat={item} working={inFlight.includes(item.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon={isIOS ? 'plus' : addIcon} accessibilityLabel="Nowa rozmowa" onPress={() => router.push('/agents')} />
      </Stack.Toolbar>
    </>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.paper },
  content: { paddingVertical: 8 },
})
