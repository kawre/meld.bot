import { type ReactNode, useEffect, useRef } from 'react'
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { KeyboardEvents } from 'react-native-keyboard-controller'
import Animated, { cancelAnimation, FadeIn, interpolate, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { fade } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { useAgent } from '../../src/lib/agents'
import { isLocked, isUnread } from '../../src/lib/pdf'
import type { Attachment } from '../../src/types'
import { attend, LASTS } from '../../src/lib/gaze'
import { inheritedSkills, offeredSkills, callOf } from '../../src/lib/skills'
import { useConversations } from './chats'
import { attach } from './attach'
import { ABOVE, BELOW, BUTTON, EDGE, useCard } from './card'
import { EDITOR } from '../../core/flow'
import { useDictation } from './useDictation'
import { EffortPicker } from './EffortPicker'
import { Face } from './Face'
import { Files } from './Files'
import { LOCKED } from './PdfCard'
import { Glass } from './ui/Glass'
import { Button } from './ui/Button'
import { Field, type FieldHandle } from './ui/Field'
import { Round } from './ui/Round'
import { Shade } from './ui/Shade'
import { useDictationStatus } from '../../src/lib/useDictationStatus'
import { Label } from './ui/Label'
import { colors, isIOS } from './theme'

/** The folded field has room for one line. */
const short = (text: string) => (text.length > 26 ? `${text.slice(0, 25).trimEnd()}…` : text)

export type Draft = { text: string; files: Attachment[] }

/** The strip of thumbnails above the text. */
const THUMB = 72
const STRIP = 10
/** The card grows by a line right away, and the chat catches up with it. */
const GROW = { duration: 110 }

function Recording() {
  const still = useReducedMotion()
  const pulse = useSharedValue(1)
  useEffect(() => {
    if (still) return
    pulse.value = withRepeat(withTiming(0.35, { duration: 800 }), -1, true)
    return () => cancelAnimation(pulse)
  }, [still, pulse])
  const glow = useAnimatedStyle(() => ({ opacity: pulse.value }))
  return (
    <View style={styles.indicator}>
      <Animated.View style={[styles.glow, glow]} />
      <View style={styles.recording} />
    </View>
  )
}

type Props = {
  agent?: string
  busy: boolean
  think: boolean
  onThink(): void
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
  onSpeech(text: string): void
  onFiles(change: (files: Attachment[]) => Attachment[]): void
  onAgent(): void
  onSend(): void
  onStop(): void
}

/**
 * A floating card: text at full width with the buttons below. When empty it folds into a capsule with the text
 * between the buttons. The field is the same one all along and the buttons stick to the bottom, so the card only grows upwards.
 */
export function Composer({ agent, busy, think, onThink, draft: { text, files }, suggestion, background, inputId, bottom, open, spread, content, onFocus, onText, onSpeech, onFiles, onAgent, onSend, onStop }: Props) {
  const { name, color } = useAgent(agent)
  const { status } = useConversations()
  const job = agent === EDITOR ? status?.editor : status?.agents[agent ?? '']
  const own = status?.agents[agent ?? '']?.skills ?? []
  const choices = offeredSkills([...own, ...inheritedSkills(own, status?.shared?.skills ?? [])], text)
  const dictation = useDictation(onSpeech)
  const { message, elapsed } = useDictationStatus(dictation)
  const ready = (text.trim() !== '' || files.length > 0) && !files.some(isUnread) && !dictation.holding
  const hint = !busy && !text && files.length === 0 && !dictation.holding ? suggestion : undefined
  const canDictate = dictation.holding || (Boolean(status?.dictation) && (open || (!busy && !hint)))
  const still = useReducedMotion()
  const { width } = useWindowDimensions()
  const compact = width < 360 && busy && ready && canDictate
  const inline = !open && dictation.listening && !busy
  const speech = message && (
    <Animated.View entering={still ? undefined : FadeIn.duration(150)} style={inline ? styles.inline : styles.speech} pointerEvents="none">
      {dictation.listening && <Recording />}
      <Label accessibilityLiveRegion="polite" kind="subheadline" numberOfLines={inline ? 1 : undefined} style={styles.status}>{message}</Label>
      {elapsed !== '' && <Label kind="subheadline" style={styles.elapsed}>{elapsed}</Label>}
    </Animated.View>
  )
  const { field, row, above, below } = useCard()
  const input = useRef<FieldHandle>(null)
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined)
  const stopWatching = () => {
    clearTimeout(leave.current)
    attend(null)
  }
  useEffect(() => stopWatching, [])
  function write(next: string) {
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
  const footer = useRef(0)
  const measured = () => {
    content.value = withTiming(typed.current + strip + over.current + footer.current, GROW)
  }
  useEffect(measured, [strip])
  useEffect(() => {
    if (isIOS) return
    // The back gesture on Android hides the keyboard but leaves the field focused.
    const listener = KeyboardEvents.addListener('keyboardDidHide', () => input.current?.blur())
    return () => listener.remove()
  }, [])

  const trailing = busy && canDictate ? BUTTON + EDGE : hint ? 32 : 0
  const place = useAnimatedStyle(() => {
    const side = interpolate(spread.value, [0, 1], [BUTTON + EDGE, 0])
    return {
      marginLeft: side,
      marginRight: side + trailing * (1 - spread.value),
      marginTop: interpolate(spread.value, [0, 1], [above, 0]),
      marginBottom: interpolate(spread.value, [0, 1], [below, row]),
    }
  }, [above, below, row, trailing])
  // The agent's name appears only once the text has made room for it.
  const reveal = useAnimatedStyle(() => ({ opacity: interpolate(spread.value, [0.5, 1], [0, 1], 'clamp') }))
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
        {!inline && speech}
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
        <Animated.View style={place}>
          <Field
            bare
            ref={input}
            multiline
            nativeID={inputId}
            value={text}
            onChangeText={write}
            onFocus={() => onFocus(true)}
            onBlur={() => { stopWatching(); onFocus(false) }}
            onLayout={({ nativeEvent }) => {
              // Folding changes only the width of the field.
              const height = Math.round(nativeEvent.layout.height)
              if (height === typed.current) return
              typed.current = height
              measured()
            }}
            placeholder={inline ? '' : busy ? t('Add something…') : hint ? short(hint) : t('Ask {name}', { name })}
            selectionColor={color}
            label={t('Message {name}', { name })}
            style={[styles.input, { minHeight: field }]}
          />
        </Animated.View>
        {inline && speech}
        <View style={[styles.controls, { height: row }]} pointerEvents="box-none">
          <Round kind="soft" icon="add" label={t('Add a photo or a file')} onPress={() => attach(onFiles)} />
          <Animated.View
            style={[styles.agent, reveal]}
            pointerEvents={open ? 'auto' : 'none'}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          >
            <Button
              kind="soft"
              size="small"
              lead={agent === EDITOR || compact ? undefined : <Face agent={agent} size={28} />}
              style={compact && styles.compact}
              label={name}
              accessibilityHint={t(agent === EDITOR ? 'Pick a model' : 'Starts a chat with another agent')}
              hitSlop={4}
              onPress={onAgent}
            />
          </Animated.View>
          {open && <Round kind={think ? 'strong' : 'soft'} selected={think} icon="think" label={t('Think longer')} onPress={onThink} />}
          {canDictate && <Round
            kind={dictation.listening ? 'strong' : 'soft'}
            style={dictation.listening && styles.stop}
            icon={dictation.listening ? 'stop' : 'mic'}
            busy={dictation.holding && !dictation.listening}
            selected={dictation.listening}
            label={dictation.working ? t('Turning speech into text…') : dictation.listening ? t('Stop dictating') : t('Dictate')}
            onPress={dictation.toggle}
          />}
          {busy && <Round kind="soft" icon="stop" label={t('Stop')} onPress={onStop} />}
          {hint && <Button kind="soft" size="small" label={t('Use')} accessibilityHint={hint} hitSlop={4} onPress={() => onText(hint)} />}
          {(!busy || ready) && !hint && (open || !canDictate) && <Round kind="strong" icon="send" label={busy ? t('Add to the reply') : t('Send')} disabled={!ready} onPress={onSend} />}
        </View>
      </Glass>
      <View onLayout={({ nativeEvent }) => {
        footer.current = Math.round(nativeEvent.layout.height)
        measured()
      }}>
        {open && job?.provider && <EffortPicker key={job.provider} providerId={job.provider} think={think || Boolean(job.think)} />}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  speech: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 14, paddingVertical: 6, marginBottom: 8, backgroundColor: colors.raised, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge },
  inline: { position: 'absolute', left: BUTTON + EDGE, right: BUTTON + EDGE, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  status: { flex: 1, fontWeight: '500' },
  elapsed: { color: colors.danger, fontWeight: '600', fontVariant: ['tabular-nums'] },
  stop: { backgroundColor: colors.danger },
  indicator: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  glow: { ...StyleSheet.absoluteFill, borderRadius: 9, backgroundColor: fade(colors.danger, 0.18) },
  recording: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
  root: { paddingHorizontal: 12, paddingTop: 8 },
  box: { borderCurve: 'continuous' },
  skills: { gap: 8, paddingBottom: 8 },
  files: { gap: 10, paddingHorizontal: 10, paddingTop: 10 },
  input: { maxHeight: 190, paddingHorizontal: 16, paddingTop: ABOVE, paddingBottom: BELOW },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: EDGE },
  agent: { flex: 1, flexDirection: 'row' },
  compact: { paddingLeft: 6, paddingRight: 6 },
})
