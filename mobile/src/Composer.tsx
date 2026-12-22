import { type ComponentRef, type ReactNode, useEffect, useRef } from 'react'
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native'
import { KeyboardEvents } from 'react-native-keyboard-controller'
import Animated, { interpolate, type SharedValue, useAnimatedStyle } from 'react-native-reanimated'
import { useAgent } from '../../src/lib/agents'
import type { Attachment } from '../../src/types'
import { attach } from './attach'
import { Face } from './Face'
import { Files } from './Files'
import { Glass } from './Glass'
import { Icon } from './Icon'
import { Label } from './Label'
import { colors, isIOS, type } from './theme'

export type Draft = { text: string; files: Attachment[] }

/** Okrągły przycisk z odstępem od krawędzi. */
const BUTTON = 36
const EDGE = 8
/** Pas miniatur nad tekstem. */
const THUMB = 72
const FILES = THUMB + 10
const TOP = 14
const BOTTOM = 6

/** Wymiary karty; rosną razem z tekstem systemowym. */
export function useCard() {
  const line = 20.5 * useWindowDimensions().fontScale
  /** Pole z jednym wierszem tekstu. */
  const field = Math.max(44, TOP + line + BOTTOM)
  /** Rząd przycisków, a zarazem cała zwinięta kapsuła. */
  const row = Math.max(BUTTON + 2 * EDGE, line + TOP + BOTTOM)
  // Tyle brakuje, żeby tekst w kapsule stał na środku.
  const above = (row - line) / 2 - TOP
  return { field, row, above, below: row - field - above }
}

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
  onFocus(focused: boolean): void
  /** Wysokość samej treści: tekstu i miniatur. */
  onContent(height: number): void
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
export function Composer({ agent, busy, draft: { text, files }, inputId, bottom, open, spread, onFocus, onContent, onText, onFiles, onAgent, onSend, onStop }: Props) {
  const { name, color } = useAgent(agent)
  const ready = text.trim() !== '' || files.length > 0
  const { field, row, above, below } = useCard()
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const typed = useRef(field)
  const strip = files.length > 0 ? FILES : 0
  useEffect(() => onContent(typed.current + strip), [strip])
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
      <View style={styles.fade} pointerEvents="none" />
      <Glass style={{ ...styles.box, borderRadius: row / 2 }}>
        {files.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.files}>
            <Files files={files} size={THUMB} onRemove={(index) => onFiles((all) => all.filter((_, i) => i !== index))} />
          </ScrollView>
        )}
        <Animated.View style={place}>
          <TextInput
            ref={input}
            multiline
            nativeID={inputId}
            value={text}
            onChangeText={onText}
            onFocus={() => onFocus(true)}
            onBlur={() => onFocus(false)}
            onLayout={({ nativeEvent }) => {
              typed.current = Math.round(nativeEvent.layout.height)
              onContent(typed.current + strip)
            }}
            placeholder={busy ? 'Dopisz…' : `Zapytaj ${name}`}
            placeholderTextColor={colors.muted}
            keyboardAppearance="dark"
            selectionColor={color}
            accessibilityLabel={`Wiadomość do ${name}`}
            style={[styles.input, { minHeight: field }]}
          />
        </Animated.View>
        <View style={[styles.controls, { height: row }]} pointerEvents="box-none">
          <Round label="Dodaj zdjęcie albo plik" quiet onPress={() => attach((added) => onFiles((all) => [...all, ...added]))}>
            <Icon name="plus" size={17} />
          </Round>
          <Animated.View
            style={[styles.agent, reveal]}
            pointerEvents={open ? 'auto' : 'none'}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          >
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
          </Animated.View>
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
  box: { borderCurve: 'continuous' },
  files: { gap: 8, paddingHorizontal: 10, paddingTop: 10 },
  input: { maxHeight: 190, paddingHorizontal: 14, paddingTop: TOP, paddingBottom: BOTTOM, color: colors.ink, fontSize: type.body.fontSize },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: EDGE },
  agent: { flex: 1, flexDirection: 'row' },
  pill: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 4, height: 36, paddingLeft: 6, paddingRight: 14, borderRadius: 18 },
  name: { flexShrink: 1, fontWeight: '500' },
  round: { width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  quiet: { backgroundColor: 'rgba(255, 255, 255, 0.12)' },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
})
