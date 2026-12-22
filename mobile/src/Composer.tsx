import { Feather } from '@expo/vector-icons'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'
import { useAgent } from '../../src/lib/agents'
import { colors, fonts } from './theme'

type Props = {
  agent?: string
  busy: boolean
  text: string
  onText(text: string): void
  onSend(text: string): void
  onStop(): void
}

export function Composer({ agent, busy, text, onText, onSend, onStop }: Props) {
  const { name, color } = useAgent(agent)
  const ready = text.trim() !== ''
  return (
    <View style={styles.box}>
      <TextInput
        multiline
        value={text}
        onChangeText={onText}
        placeholder={busy ? `${name} pracuje · Dopisz…` : `${name} · Napisz…`}
        placeholderTextColor={colors.muted}
        keyboardAppearance="dark"
        selectionColor={color}
        accessibilityLabel="Wiadomość"
        style={styles.input}
      />
      {busy && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zatrzymaj"
          onPress={onStop}
          style={[styles.round, { backgroundColor: ready ? colors.pressed : color }]}
        >
          <View style={[styles.square, { backgroundColor: ready ? colors.ink : colors.paper }]} />
        </Pressable>
      )}
      {(!busy || ready) && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={busy ? 'Dopisz' : 'Wyślij'}
          disabled={!ready}
          onPress={() => onSend(text.trim())}
          style={[styles.round, { backgroundColor: ready ? color : colors.pressed }]}
        >
          <Feather name="arrow-up" size={20} color={ready ? colors.paper : colors.muted} />
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginHorizontal: 12, marginTop: 4, padding: 5, borderRadius: 26, borderWidth: 1, borderColor: colors.edge, backgroundColor: colors.raised },
  input: { flex: 1, minHeight: 40, maxHeight: 140, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 9, color: colors.ink, fontFamily: fonts.regular, fontSize: 16 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  square: { width: 12, height: 12, borderRadius: 3 },
})
