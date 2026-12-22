import type { ReactNode } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'
import { useAgent } from '../../src/lib/agents'
import { Glass } from './Glass'
import { Icon } from './Icon'
import { colors, type } from './theme'

type Props = {
  agent?: string
  busy: boolean
  text: string
  inputId: string
  /** Odstęp od dolnej krawędzi ekranu. */
  bottom: number
  onText(text: string): void
  onSend(text: string): void
  onStop(): void
}

/** Pływające pole wiadomości; treść rozmowy przechodzi pod nim. */
export function Composer({ agent, busy, text, inputId, bottom, onText, onSend, onStop }: Props) {
  const { name, color } = useAgent(agent)
  const ready = text.trim() !== ''
  return (
    <View style={[styles.root, { paddingBottom: bottom }]} pointerEvents="box-none">
      <View style={styles.fade} pointerEvents="none" />
      <Glass style={styles.box}>
        <TextInput
          multiline
          nativeID={inputId}
          value={text}
          onChangeText={onText}
          placeholder={busy ? 'Dopisz…' : 'Wiadomość'}
          placeholderTextColor={colors.muted}
          keyboardAppearance="dark"
          selectionColor={color}
          accessibilityLabel={`Wiadomość do ${name}`}
          style={styles.input}
        />
        {busy && (
          <Round label="Zatrzymaj" color={ready ? colors.pressed : color} onPress={onStop}>
            <Icon name="stop" size={14} color={ready ? colors.ink : colors.paper} />
          </Round>
        )}
        {ready && (
          <Round label={busy ? 'Dopisz' : 'Wyślij'} color={color} onPress={() => onSend(text.trim())}>
            <Icon name="send" size={17} color={colors.paper} bold />
          </Round>
        )}
      </Glass>
    </View>
  )
}

function Round({ label, color, onPress, children }: { label: string; color: string; onPress(): void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { backgroundColor: color }, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 12, paddingTop: 10 },
  // Tekst rozmowy gaśnie pod polem, zamiast wystawać spod niego.
  fade: { ...StyleSheet.absoluteFill, backgroundImage: 'linear-gradient(to bottom, rgba(18, 18, 18, 0), rgba(18, 18, 18, 0.92) 70%)' },
  box: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, minHeight: 44, padding: 5, borderRadius: 22, borderCurve: 'continuous' },
  input: { flex: 1, minHeight: 34, maxHeight: 168, paddingHorizontal: 11, paddingTop: 6, paddingBottom: 6, color: colors.ink, fontSize: type.body.fontSize },
  round: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
})
