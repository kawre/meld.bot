import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { KeyboardEvents } from 'react-native-keyboard-controller'
import Animated, { FadeIn, interpolate, type SharedValue, useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated'
import { t } from '../../src/i18n'
import { useAgent } from '../../src/lib/agents'
import { isLocked, isUnread } from '../../src/lib/pdf'
import type { Attachment } from '../../src/types'
import { attend, LASTS } from '../../src/lib/gaze'
import { type Span, splitSpoken } from '../../src/lib/spokenText'
import { offeredSkills, callOf } from '../../src/lib/skills'
import { useConversations } from './chats'
import { attach } from './attach'
import { ABOVE, BELOW, BUTTON, EDGE, useCard } from './card'
import { EDITOR } from '../../core/flow'
import { useDictation } from './useDictation'
import { Files } from './Files'
import { LOCKED } from './PdfCard'
import { Glass } from './ui/Glass'
import { Button } from './ui/Button'
import { Field, type FieldHandle } from './ui/Field'
import { Press } from './ui/Press'
import { Round } from './ui/Round'
import { Shade } from './ui/Shade'
import { WAVE, waveHeight, waveOpacity } from '../../src/lib/dictation'
import { useDictationStatus, useWaveform } from '../../src/lib/useDictationStatus'
import { Label } from './ui/Label'
import { colors, isIOS } from './theme'

export type Draft = { text: string; files: Attachment[]; spoken: readonly Span[] }

/** The strip of thumbnails above the text. */
const THUMB = 72
const STRIP = 10
/** The card grows by a line right away, and the chat catches up with it. */
const GROW = { duration: 110 }
const WAVE_HEIGHT = 24

const TAB_WIDTH = 42

function Suggestion({ hint, field, accept }: { hint: string; field: number; accept(): void }) {
  const [split, setSplit] = useState(0)
  return (
    <View pointerEvents="box-none" style={[styles.input, { minHeight: field }]}>
      <Label
        accessible={false}
        pointerEvents="none"
        style={styles.measure}
        onTextLayout={({ nativeEvent: { lines } }) => setSplit(lines.length > 1 ? lines[0].text.length : 0)}
      >{hint}</Label>
      {split > 0 && <Label accessible={false} pointerEvents="none" muted numberOfLines={1}>{hint.slice(0, split).trimEnd()}</Label>}
      <View pointerEvents="box-none" style={styles.lastLine}>
        <Label accessible={false} pointerEvents="none" muted numberOfLines={1} ellipsizeMode="tail" style={styles.tail}>{hint.slice(split).trimStart()}</Label>
        <Press style={styles.tab} hitSlop={6} label={`${t('Use the suggested message')}: ${hint}`} onPress={accept}>
          <Label kind="caption1" muted maxFontSizeMultiplier={1.2} style={styles.key}>Tab</Label>
        </Press>
      </View>
    </View>
  )
}

function Waveform({ level, message }: { level: RefObject<number | null>; message: string }) {
  const bars = useWaveform(level, 64)
  if (!bars) return <Label kind="subheadline" style={styles.status} numberOfLines={1}>{message}</Label>
  return (
    <View accessible accessibilityLabel={message} style={styles.wave}>
      {bars.map((value, i) => <View key={i} style={[styles.bar, { height: waveHeight(value, WAVE_HEIGHT), opacity: waveOpacity(value) * Math.min(1, (i + 1) / (bars.length * 0.4)) }]} />)}
    </View>
  )
}

type Props = {
  agent?: string
  busy: boolean
  think: boolean
  onThink(): void
  slot: string
  draft: Draft
  /** What the agent thinks the user may want to write next. */
  suggestion?: string
  /** What runs in the background, shown above the card. */
  background?: ReactNode
  inputId: string
  /** Distance from the bottom edge of the screen. */
  bottom: number
  /** Two rows; without it, a single-row capsule. */
  open: boolean
  /** The same as a transition from 0 to 1. */
  spread: SharedValue<number>
  /** The height of the content alone goes here: the text, thumbnails and background work. */
  content: SharedValue<number>
  onFocus(focused: boolean): void
  onText(text: string): void
  onSpeech(text: string, before: string): void
  onUnsaid(text: string): void
  onDictating(dictating: boolean): void
  onFiles(change: (files: Attachment[]) => Attachment[]): void
  onSend(): void
  onStop(): void
}

/**
 * A floating card: text at full width with the buttons below. When empty it folds into a capsule with the text
 * between the buttons. The field is the same one all along and the buttons stick to the bottom, so the card only grows upwards.
 */
export function Composer({ agent, busy, think, onThink, slot, draft: { text, files, spoken }, suggestion, background, inputId, bottom, open, spread, content, onFocus, onText, onSpeech, onUnsaid, onDictating, onFiles, onSend, onStop }: Props) {
  const { name, color } = useAgent(agent)
  const { status } = useConversations()
  const job = agent === EDITOR ? status?.editor : status?.agents[agent ?? '']
  const choices = offeredSkills(agent === EDITOR ? [] : status?.shared?.skills ?? [], text)
  const dictation = useDictation(onSpeech, onUnsaid, slot, submit)
  const { message, elapsed } = useDictationStatus(dictation)
  const ready = !files.some(isUnread) && (dictation.listening || (!dictation.holding && (text.trim() !== '' || files.length > 0)))
  function submit() {
    if (!ready) return
    if (dictation.listening) return dictation.stop(true)
    onSend()
  }
  const hint = !busy && !text && files.length === 0 && !dictation.holding ? suggestion : undefined
  const canDictate = dictation.holding || (Boolean(status?.dictation) && (open || !busy))
  const still = useReducedMotion()
  useEffect(() => {
    onDictating(dictation.holding)
    return () => onDictating(false)
  }, [dictation.holding])
  const { field, row, above, below } = useCard()
  const input = useRef<FieldHandle>(null)
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined)
  const stopWatching = () => {
    clearTimeout(leave.current)
    attend(null)
  }
  useEffect(() => stopWatching, [])
  function write(next: string) {
    if (hint && next === '\t') return onText(hint)
    onText(next)
    if (!next) return stopWatching()
    input.current?.measureInWindow((x, y, width, height) => {
      if (!input.current?.isFocused()) return
      attend({ x: x + width / 2, y: y + height / 2 })
      clearTimeout(leave.current)
      leave.current = setTimeout(stopWatching, LASTS)
    })
  }
  const typed = useRef(field)
  const strip = files.length > 0 ? STRIP + (files.some(isLocked) ? LOCKED : THUMB) : 0
  /** Height of what lies above the card; the chat makes room for it like for the thumbnails. */
  const over = useRef(0)
  const measured = () => {
    content.value = withTiming(typed.current + strip + over.current, GROW)
  }
  useEffect(measured, [strip])
  useEffect(() => {
    if (isIOS) return
    // The back gesture on Android hides the keyboard but leaves the field focused.
    const listener = KeyboardEvents.addListener('keyboardDidHide', () => input.current?.blur())
    return () => listener.remove()
  }, [])

  const showThink = open && !message && !job?.think
  const trailing = dictation.listening || (busy && canDictate) ? BUTTON + EDGE : 0
  const place = useAnimatedStyle(() => {
    const inset = hint && spread.value < 1 ? 1 : 1 - spread.value
    const side = (BUTTON + EDGE) * inset
    return {
      marginLeft: hint && showThink ? side * 2 : side,
      marginRight: hint && !canDictate ? EDGE : side + trailing * inset,
      marginTop: interpolate(spread.value, [0, 1], [above, 0]),
      marginBottom: interpolate(spread.value, [0, 1], [below, row]),
    }
  }, [above, below, row, trailing, hint, showThink, canDictate])
  return (
    <View style={[styles.root, { paddingBottom: bottom }]} pointerEvents="box-none">
      {/* The chat text fades under the card but stays visible beneath the glass. */}
      <Shade at="bottom" />
      {/* Always present, so it also reports when the background work is gone. */}
      <View
        pointerEvents="box-none"
        onLayout={({ nativeEvent }) => {
          const height = Math.round(nativeEvent.layout.height)
          if (height === over.current) return
          over.current = height
          measured()
        }}
      >
        {background}
        {dictation.problem !== '' && <View style={styles.speech}>
          <Label accessibilityRole="alert" kind="subheadline" style={{ flex: 1, color: colors.error }}>{dictation.problem}</Label>
          <Round kind="plain" icon="close" label={t('Close')} onPress={dictation.dismiss} />
        </View>}
        {choices.length > 0 && <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.skills}>
          {choices.map(skill => <Button key={skill.id} kind="raised" size="medium" icon="skill" label={skill.name} onPress={() => onText(callOf(skill))} />)}
        </ScrollView>}
      </View>
      <Glass style={{ ...styles.box, borderRadius: row / 2 }}>
        {files.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.files}>
            <Files files={files} size={THUMB} onRemove={(index) => onFiles((all) => all.filter((_, i) => i !== index))} />
          </ScrollView>
        )}
        <Animated.View
          style={place}
          onLayout={({ nativeEvent }) => {
            // Folding changes only the width of the field.
            const height = Math.round(nativeEvent.layout.height)
            if (height === typed.current) return
            typed.current = height
            measured()
          }}
        >
          <Field
            bare
            ref={input}
            multiline
            nativeID={inputId}
            value={spoken.length > 0 ? undefined : text}
            onChangeText={write}
            onFocus={() => onFocus(true)}
            onBlur={() => { stopWatching(); onFocus(false) }}
            placeholder={message ? message : hint ? '' : busy ? t('Add something…') : t('Ask {name}', { name })}
            selectionColor={color}
            label={t('Message {name}', { name })}
            style={[styles.input, { minHeight: field }, hint ? StyleSheet.absoluteFill : undefined]}
          >
            {spoken.length > 0 ? <Text>{splitSpoken(text, spoken).map((piece, index) => <Text key={index} style={piece.spoken && styles.spoken}>{piece.text}</Text>)}</Text> : undefined}
          </Field>
          {hint && <Suggestion key={hint} hint={hint} field={field} accept={() => { onText(hint); input.current?.focus() }} />}
        </Animated.View>
        <View style={[styles.controls, { height: row }]} pointerEvents="box-none">
          <Round kind="soft" icon="add" label={t('Add a photo or a file')} onPress={() => attach(onFiles)} />
          {showThink && <Round kind={think ? 'strong' : 'soft'} selected={think} icon="think" label={t(think ? 'Turn off longer thinking' : 'Think longer')} onPress={onThink} />}
          {message ? (
            <Animated.View entering={still ? undefined : FadeIn.duration(150)} pointerEvents="none" style={styles.voice}>
              {dictation.listening ? <Waveform level={dictation.level} message={message} /> :
                <Label accessibilityLiveRegion="polite" kind="footnote" muted style={styles.status} numberOfLines={1}>{text ? message : ''}</Label>}
              {elapsed !== '' && <Label kind="footnote" muted style={styles.elapsed}>{elapsed}</Label>}
            </Animated.View>
          ) : <View pointerEvents="none" style={styles.space} />}
          {canDictate && <Round
            kind="soft"
            icon={dictation.listening ? 'stop' : 'mic'}
            busy={dictation.holding && !dictation.listening}
            selected={dictation.listening}
            label={dictation.working ? t('Turning speech into text…') : dictation.listening ? t('Stop dictating') : t('Dictate')}
            onPress={dictation.toggle}
          />}
          {busy && <Round kind="soft" icon="stop" label={t('Stop')} onPress={onStop} />}
          {!hint && (dictation.listening || (!dictation.holding && (!busy || ready) && (open || !canDictate))) && <Round kind="strong" icon="send" label={busy ? t('Add to the reply') : t('Send')} disabled={!ready} onPress={submit} />}
        </View>
      </Glass>
    </View>
  )
}

const styles = StyleSheet.create({
  speech: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 14, paddingVertical: 6, marginBottom: 8, backgroundColor: colors.raised, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge },
  status: { flex: 1, fontWeight: '500' },
  elapsed: { fontWeight: '500', fontVariant: ['tabular-nums'] },
  wave: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: WAVE.gap, height: WAVE_HEIGHT, overflow: 'hidden' },
  bar: { width: WAVE.bar, borderRadius: WAVE.bar / 2, backgroundColor: colors.ink },
  root: { paddingHorizontal: 12, paddingTop: 8 },
  box: { borderCurve: 'continuous' },
  skills: { gap: 8, paddingBottom: 8 },
  files: { gap: 10, paddingHorizontal: 10, paddingTop: 10 },
  /** The folded field has room for one line. */
  input: { maxHeight: 190, paddingHorizontal: 16, paddingTop: ABOVE, paddingBottom: BELOW },
  measure: { position: 'absolute', top: 0, left: 16, right: 16 + TAB_WIDTH, opacity: 0 },
  lastLine: { flexDirection: 'row', alignItems: 'center' },
  tail: { flexShrink: 1 },
  tab: { width: TAB_WIDTH - 6, marginLeft: 6, borderWidth: 1, borderColor: colors.edge, borderRadius: 5, paddingVertical: 1, alignItems: 'center' },
  key: { fontWeight: '500' },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: EDGE },
  space: { flex: 1 },
  voice: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  spoken: { color: colors.tint },
})
