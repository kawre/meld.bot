import { router } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAgents } from '../../../src/lib/agents'
import { useConversations } from '../chats'
import { Face } from '../Face'
import { Label } from '../Label'
import { colors } from '../theme'

/** Arkusz z wyborem agenta do nowej rozmowy. */
export default function Agents() {
  const agents = useAgents()
  const { start } = useConversations()
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  return (
    <View style={{ paddingBottom: Math.max(bottom, 12) }}>
      <Label kind="headline" accessibilityRole="header" style={styles.title}>Nowa rozmowa</Label>
      {/* Arkusz ma wysokość treści; dopiero długa lista własnych agentów się przewija. */}
      <ScrollView style={{ maxHeight: height * 0.7 }} alwaysBounceVertical={false}>
        {Object.entries(agents).map(([id, { name, role }]) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            onPress={() => {
              start(id)
              // Z listy otwiera rozmowę, a z rozmowy wraca do niej, już pustej.
              router.dismissTo('/chat')
            }}
          >
            <Face agent={id} size={46} />
            <View style={styles.text}>
              <Label kind="headline">{name}</Label>
              <Label kind="subheadline" muted>{role}</Label>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  title: { paddingTop: 24, paddingBottom: 12, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 20, paddingVertical: 6 },
  pressed: { backgroundColor: colors.pressed },
  text: { flex: 1 },
})
