import { useEffect, useRef } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardEvents } from 'react-native-keyboard-controller'
import Animated, { interpolate, type SharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated'
import { useAgent } from '../../src/lib/agents'
import type { Attachment } from '../../src/types'
import { attach } from './attach'
import { ABOVE, BELOW, BUTTON, EDGE, useCard } from './card'
import { Face } from './Face'
import { Files } from './Files'
import { Glass } from './ui/Glass'
import { Button } from './ui/Button'
import { Field, type FieldHandle } from './ui/Field'
import { Round } from './ui/Round'
import { Shade } from './ui/Shade'
import { isIOS } from './theme'

export type Draft = { text: string; files: Attachment[] }

/** Pas miniatur nad tekstem. */
const THUMB = 72
const FILES = THUMB + 10
/** Karta rośnie o wiersz od razu, a rozmowa dojeżdża za nią. */
const GROW = { duration: 90 }

type Props = {
  agent?: string
  busy: boolean
  draft: Draft
  inputId: string
  /** Odstęp od dolnej krawędzi ekranu. */
  bottom: number
  /** Dwa rzędy; bez tego jednorzędowa kapsuła. */
  open: boolean
  /** To samo jako przejście od 0 do 1. */
  spread: SharedValue<number>
  /** Tu trafia wysokość samej treści: tekstu i miniatur. */
  content: SharedValue<number>
  onFocus(focused: boolean): void
  onText(text: string): void
  onFiles(change: (files: Attachment[]) => Attachment[]): void
  onAgent(): void
  onSend(): void
  onStop(): void
}

/**
 * Pływająca karta: tekst na całą szerokość, a pod nim przyciski. Pusta zwija się do kapsuły, w której tekst stoi
 * między przyciskami. Pole jest cały czas to samo, a przyciski trzymają się dołu, więc karta rośnie tylko w górę.
 */
export function Composer({ agent, busy, draft: { text, files }, inputId, bottom, open, spread, content, onFocus, onText, onFiles, onAgent, onSend, onStop }: Props) {
  const { name, color } = useAgent(agent)
  const ready = text.trim() !== '' || files.length > 0
  const { field, row, above, below } = useCard()
  const input = useRef<FieldHandle>(null)
  const typed = useRef(field)
  const strip = files.length > 0 ? FILES : 0
  const measured = () => {
    content.value = withTiming(typed.current + strip, GROW)
  }
  useEffect(measured, [strip])
  useEffect(() => {
    if (isIOS) return
    // Gest cofania na Androidzie chowa klawiaturę, ale zostawia pole zaznaczone.
    const listener = KeyboardEvents.addListener('keyboardDidHide', () => input.current?.blur())
    return () => listener.remove()
  }, [])

  const place = useAnimatedStyle(() => {
    const side = interpolate(spread.value, [0, 1], [BUTTON + EDGE, 0])
    return {
      marginLeft: side,
      marginRight: side,
      marginTop: interpolate(spread.value, [0, 1], [above, 0]),
      marginBottom: interpolate(spread.value, [0, 1], [below, row]),
    }
  }, [above, below, row])
  // Nazwa agenta pojawia się dopiero, gdy tekst zwolni jej miejsce.
  const reveal = useAnimatedStyle(() => ({ opacity: interpolate(spread.value, [0.5, 1], [0, 1], 'clamp') }))
  return (
    <View style={[styles.root, { paddingBottom: bottom }]} pointerEvents="box-none">
      {/* Tekst rozmowy gaśnie pod kartą, ale zostaje pod szkłem widoczny. */}
      <Shade at="bottom" />
      <Glass style={{ ...styles.box, borderRadius: row / 2 }}>
        {files.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.files}>
            <Files files={files} size={THUMB} onRemove={(index) => onFiles((all) => all.filter((_, i) => i !== index))} />
          </ScrollView>
        )}
        <Animated.View style={place}>
          <Field
            bare
            ref={input}
            multiline
            nativeID={inputId}
            value={text}
            onChangeText={onText}
            onFocus={() => onFocus(true)}
            onBlur={() => onFocus(false)}
            onLayout={({ nativeEvent }) => {
              // Zwijanie zmienia samą szerokość pola.
              const height = Math.round(nativeEvent.layout.height)
              if (height === typed.current) return
              typed.current = height
              measured()
            }}
            placeholder={busy ? 'Dopisz…' : `Zapytaj ${name}`}
            selectionColor={color}
            label={`Wiadomość do ${name}`}
            style={[styles.input, { minHeight: field }]}
          />
        </Animated.View>
        <View style={[styles.controls, { height: row }]} pointerEvents="box-none">
          <Round kind="soft" icon="add" label="Dodaj zdjęcie albo plik" onPress={() => attach((added) => onFiles((all) => [...all, ...added]))} />
          <Animated.View
            style={[styles.agent, reveal]}
            pointerEvents={open ? 'auto' : 'none'}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          >
            <Button
              kind="soft"
              size="small"
              lead={<Face agent={agent} size={28} />}
              label={name}
              accessibilityHint="Zaczyna rozmowę z innym agentem"
              hitSlop={4}
              onPress={onAgent}
            />
          </Animated.View>
          {busy && <Round kind="soft" icon="stop" label="Zatrzymaj" onPress={onStop} />}
          {(!busy || ready) && <Round kind="strong" icon="send" label={busy ? 'Dopisz' : 'Wyślij'} disabled={!ready} onPress={onSend} />}
        </View>
      </Glass>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 9, paddingTop: 8 },
  box: { borderCurve: 'continuous' },
  files: { gap: 8, paddingHorizontal: 10, paddingTop: 10 },
  input: { maxHeight: 190, paddingHorizontal: 14, paddingTop: ABOVE, paddingBottom: BELOW },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: EDGE },
  agent: { flex: 1, flexDirection: 'row' },
})
