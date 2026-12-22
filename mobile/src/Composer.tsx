import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useAgent } from '../../src/lib/agents'
import type { Attachment } from '../../src/types'
import { attach } from './attach'
import { Face } from './Face'
import { Files } from './Files'
import { Glass } from './Glass'
import { Icon } from './Icon'
import { Label } from './Label'
import { colors, type } from './theme'

export type Draft = { text: string; files: Attachment[] }

type Props = {
  agent?: string
  busy: boolean
  draft: Draft
  inputId: string
  /** Odstęp od dolnej krawędzi ekranu. */
  bottom: number
  onText(text: string): void
  onFiles(change: (files: Attachment[]) => Attachment[]): void
  onAgent(): void
  onSend(): void
  onStop(): void
}

/** Pływająca karta: tekst na całą szerokość, a pod nim przyciski. Treść rozmowy przechodzi pod nią. */
export function Composer({ agent, busy, draft: { text, files }, inputId, bottom, onText, onFiles, onAgent, onSend, onStop }: Props) {
  const { name, color } = useAgent(agent)
  const ready = text.trim() !== '' || files.length > 0
  return (
    <View style={[styles.root, { paddingBottom: bottom }]} pointerEvents="box-none">
      <View style={styles.fade} pointerEvents="none" />
      <Glass style={styles.box}>
        {files.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.files}>
            <Files files={files} size={72} onRemove={(index) => onFiles((all) => all.filter((_, i) => i !== index))} />
          </ScrollView>
        )}
        <TextInput
          multiline
          nativeID={inputId}
          value={text}
          onChangeText={onText}
          placeholder={busy ? 'Dopisz…' : `Zapytaj ${name}`}
          placeholderTextColor={colors.muted}
          keyboardAppearance="dark"
          selectionColor={color}
          accessibilityLabel={`Wiadomość do ${name}`}
          style={styles.input}
        />
        <View style={styles.controls}>
          <Round label="Dodaj zdjęcie albo plik" quiet onPress={() => attach((added) => onFiles((all) => [...all, ...added]))}>
            <Icon name="plus" size={17} />
          </Round>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={name}
            accessibilityHint="Zaczyna rozmowę z innym agentem"
            hitSlop={4}
            style={({ pressed }) => [styles.pill, styles.quiet, pressed && styles.pressed]}
            onPress={onAgent}
          >
            <Face agent={agent} size={28} />
            <Label kind="subheadline" numberOfLines={1} maxFontSizeMultiplier={1.4} style={styles.name}>{name}</Label>
          </Pressable>
          <View style={styles.space} />
          {busy && (
            <Round label="Zatrzymaj" quiet onPress={onStop}>
              <Icon name="stop" size={15} />
            </Round>
          )}
          {(!busy || ready) && (
            <Round label={busy ? 'Dopisz' : 'Wyślij'} disabled={!ready} onPress={onSend}>
              <Icon name="send" size={17} color={colors.paper} bold />
            </Round>
          )}
        </View>
      </Glass>
    </View>
  )
}

type RoundProps = { label: string; quiet?: boolean; disabled?: boolean; onPress(): void; children: ReactNode }

function Round({ label, quiet, disabled, onPress, children }: RoundProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.round, quiet && styles.quiet, disabled && styles.disabled, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 9, paddingTop: 8 },
  // Tekst rozmowy gaśnie pod kartą, ale zostaje pod szkłem widoczny.
  fade: { ...StyleSheet.absoluteFill, backgroundImage: 'linear-gradient(to bottom, rgba(18, 18, 18, 0), rgba(18, 18, 18, 0.9))' },
  box: { borderRadius: 26, borderCurve: 'continuous' },
  files: { gap: 8, paddingHorizontal: 10, paddingTop: 10 },
  input: { minHeight: 44, maxHeight: 190, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 6, color: colors.ink, fontSize: type.body.fontSize },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 4, height: 36, paddingLeft: 6, paddingRight: 14, borderRadius: 18 },
  name: { flexShrink: 1, fontWeight: '500' },
  space: { flex: 1 },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  quiet: { backgroundColor: 'rgba(255, 255, 255, 0.12)' },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
})
