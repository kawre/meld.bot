import { router } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAgents } from '../../../src/lib/agents'
import { useConversations } from '../chats'
import { Face } from '../Face'
import { Icon } from '../Icon'
import { Label } from '../Label'
import { colors } from '../theme'

/** Arkusz z filtrem zakładki „Rozmowy”: jeden agent albo wszyscy i same nieprzeczytane. */
export default function Filter() {
  const agents = useAgents()
  const { filter, setFilter } = useConversations()
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const row = (agent: string | undefined, name: string) => {
    const selected = filter.agent === agent
    return (
      <Pressable
        key={agent ?? 'wszyscy'}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        onPress={() => {
          setFilter({ ...filter, agent })
          router.back()
        }}
      >
        <View style={styles.face}>{agent ? <Face agent={agent} size={46} /> : <Icon name="chats" size={22} color={colors.muted} />}</View>
        <Label style={styles.name}>{name}</Label>
        {selected && <Icon name="check" size={17} />}
      </Pressable>
    )
  }
  return (
    <View style={{ paddingBottom: Math.max(bottom, 12) }}>
      <Label kind="headline" accessibilityRole="header" style={styles.title}>Pokaż rozmowy</Label>
      <ScrollView style={{ maxHeight: height * 0.7 }} alwaysBounceVertical={false}>
        <View style={styles.row}>
          <Label style={styles.name}>Tylko nieprzeczytane</Label>
          <Switch accessibilityLabel="Tylko nieprzeczytane" value={filter.unread} onValueChange={(unread) => setFilter({ ...filter, unread })} />
        </View>
        {row(undefined, 'Wszyscy agenci')}
        {Object.entries(agents).map(([id, { name }]) => row(id, name))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  title: { paddingTop: 24, paddingBottom: 12, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 20, paddingVertical: 4 },
  pressed: { backgroundColor: colors.pressed },
  face: { width: 46, alignItems: 'center' },
  name: { flex: 1 },
})
