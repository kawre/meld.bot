import { Feather } from '@expo/vector-icons'
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LEAD, useAgents } from '../../src/lib/agents'
import type { Chat } from '../../src/types'
import { Face } from './Face'
import { colors, fonts } from './theme'

type Props = {
  open: boolean
  agent: string
  chats: Chat[]
  activeId?: string
  working: string[]
  onClose(): void
  onAgent(id: string): void
  onChat(id: string): void
  onRemove(chat: Chat): void
}

/** Agenci i historia rozmów. */
export function Menu({ open, agent, chats, activeId, working, onClose, onAgent, onChat, onRemove }: Props) {
  const agents = useAgents()
  const { top, bottom } = useSafeAreaInsets()
  const confirm = (chat: Chat) =>
    Alert.alert('Usunąć rozmowę?', chat.title, [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: () => onRemove(chat) },
    ])

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: top }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Agenci</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Zamknij" hitSlop={8} style={styles.icon} onPress={onClose}>
            <Feather name="x" size={20} color={colors.ink} />
          </Pressable>
        </View>
        <FlatList
          data={[...chats].sort((a, b) => b.updatedAt - a.updatedAt)}
          keyExtractor={({ id }) => id}
          contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: bottom + 16 }}
          ListHeaderComponent={
            <>
              {Object.entries(agents).map(([id, { name, role }]) => (
                <Pressable key={id} accessibilityRole="button" style={[styles.row, id === agent && styles.active]} onPress={() => onAgent(id)}>
                  <Face agent={id} size={46} />
                  <View style={styles.label}>
                    <Text style={styles.name}>
                      {name}
                      {id === LEAD && <Text style={styles.star}> ★</Text>}
                    </Text>
                    <Text style={styles.muted}>{working.includes(id) ? 'pracuje…' : role}</Text>
                  </View>
                </Pressable>
              ))}
              <Text style={[styles.title, styles.section]}>Rozmowy</Text>
              {chats.length === 0 && <Text style={[styles.muted, styles.empty]}>Tu pojawią się Twoje rozmowy z telefonu.</Text>}
            </>
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Przytrzymaj, aby usunąć"
              style={[styles.row, item.id === activeId && styles.active]}
              onPress={() => onChat(item.id)}
              onLongPress={() => confirm(item)}
            >
              <Face agent={item.agent} size={32} />
              <Text numberOfLines={1} style={[styles.chat, item.unread && styles.unread]}>{item.title}</Text>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.rail },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56, paddingLeft: 20, paddingRight: 12 },
  title: { color: colors.ink, fontFamily: fonts.bold, fontSize: 18 },
  section: { paddingHorizontal: 10, paddingTop: 24, paddingBottom: 8 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16 },
  active: { backgroundColor: colors.active },
  label: { flex: 1 },
  name: { color: colors.ink, fontFamily: fonts.bold, fontSize: 16 },
  star: { color: '#f69412' },
  muted: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14 },
  empty: { paddingHorizontal: 10 },
  chat: { flex: 1, color: colors.ink, fontFamily: fonts.regular, fontSize: 16 },
  unread: { fontFamily: fonts.bold },
})
