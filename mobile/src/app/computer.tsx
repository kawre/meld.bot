import { Stack, useFocusEffect } from 'expo-router'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { AppState, Image, StyleSheet, View } from 'react-native'
import { GestureDetector, useExclusiveGestures, useLongPressGesture, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { side } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { pointIn, textInputs } from '../../../src/lib/desktop'
import { useDesktop } from '../../../src/lib/useDesktop'
import { useConversations } from '../chats'
import { colors } from '../theme'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Label } from '../ui/Label'
import { Round } from '../ui/Round'
import { Spinner } from '../ui/Spinner'

const MAX_SCALE = 6
const SCROLL = 5
const notes = {
  agents: 'You are only watching. To click and type, choose "I control".',
  elsewhere: 'You are controlling from another device. Choose "I control" to do it here.',
  mine: 'You are in control. Tap to click, hold for the right button, pinch to zoom. Meld Bot waits until you give it back.',
} as const
const middle = { x: 0.5, y: 0.5 }

const subscribe = (listener: () => void) => {
  const change = AppState.addEventListener('change', listener)
  return () => change.remove()
}
const isActive = () => AppState.currentState === 'active'

export default function Computer() {
  const { status, connection } = useConversations()
  const [focused, setFocused] = useState(false)
  useFocusEffect(useCallback(() => {
    setFocused(true)
    return () => setFocused(false)
  }, []))
  const active = useSyncExternalStore(subscribe, isActive)
  const safe = status?.safe ?? false
  const { image, problem, mode, control, send } = useDesktop(focused && active, connection)
  const mine = safe && mode === 'mine'
  const [aspect, setAspect] = useState(1366 / 850)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [text, setText] = useState('')
  const [last, setLast] = useState(middle)
  const { bottom } = useSafeAreaInsets()

  const scale = useSharedValue(1)
  const left = useSharedValue(0)
  const top = useSharedValue(0)
  const from = useSharedValue({ scale: 1, left: 0, top: 0 })
  const { width, height } = box

  const click = (x: number, y: number, look: { scale: number; left: number; top: number }, button: 'left' | 'right') => {
    const point = pointIn({ x, y }, box, aspect, look)
    if (!point || !mine) return
    setLast(point)
    send({ action: 'click', ...point, button })
  }
  const pinch = usePinchGesture({
    onActivate: () => {
      'worklet'
      from.value = { ...from.value, scale: scale.value }
    },
    onUpdate: (event) => {
      'worklet'
      const next = Math.min(MAX_SCALE, Math.max(1, from.value.scale * event.scale))
      const change = next / scale.value
      const limitX = (width * (next - 1)) / 2
      const limitY = (height * (next - 1)) / 2
      left.value = Math.min(limitX, Math.max(-limitX, (event.focalX - width / 2) * (1 - change) + left.value * change))
      top.value = Math.min(limitY, Math.max(-limitY, (event.focalY - height / 2) * (1 - change) + top.value * change))
      scale.value = next
    },
  })
  const pan = usePanGesture({
    maxPointers: 1,
    onActivate: () => {
      'worklet'
      from.value = { ...from.value, left: left.value, top: top.value }
    },
    onUpdate: (event) => {
      'worklet'
      const limitX = (width * (scale.value - 1)) / 2
      const limitY = (height * (scale.value - 1)) / 2
      left.value = Math.min(limitX, Math.max(-limitX, from.value.left + event.translationX))
      top.value = Math.min(limitY, Math.max(-limitY, from.value.top + event.translationY))
    },
  })
  const tap = useTapGesture({
    onActivate: (event) => {
      'worklet'
      scheduleOnRN(click, event.x, event.y, { scale: scale.value, left: left.value, top: top.value }, 'left')
    },
  })
  const hold = useLongPressGesture({
    onActivate: (event) => {
      'worklet'
      scheduleOnRN(click, event.x, event.y, { scale: scale.value, left: left.value, top: top.value }, 'right')
    },
  })
  const gesture = useSimultaneousGestures(pinch, useExclusiveGestures(pan, hold, tap))
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: left.value }, { translateY: top.value }, { scale: scale.value }] }))

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <Stack.Screen options={{ title: t("Meld Bot's computer"), headerTransparent: false, gestureEnabled: false }} />
      <GestureDetector gesture={gesture}>
        <View style={styles.screen} onLayout={({ nativeEvent: { layout } }) => setBox({ width: layout.width, height: layout.height })}>
          {image ? (
            <Animated.View style={[styles.fill, animated]}>
              <Image source={{ uri: image }} fadeDuration={0} resizeMode="contain" accessibilityLabel={t("The screen of Meld Bot's computer")}
                onLoad={({ nativeEvent: { source } }) => setAspect(source.width / source.height)} style={styles.fill} />
            </Animated.View>
          ) : !problem && <Spinner size="large" label={t('Loading…')} />}
        </View>
      </GestureDetector>
      <View style={[styles.controls, { paddingBottom: Math.max(bottom, 12) }]}>
        <Label kind="footnote" muted>{problem ?? t(safe ? notes[mode] : 'You can only watch: this network is not encrypted.')}</Label>
        {safe && (
          <View style={styles.row}>
            <Button kind={mode === 'agents' ? 'raised' : 'quiet'} selected={mode === 'agents'} disabled={mode === 'elsewhere'} size="small" icon="agent" label={t('Meld Bot controls')} onPress={() => control(false)} />
            <Button kind={mode === 'mine' ? 'raised' : 'quiet'} selected={mode === 'mine'} size="small" icon="user" label={t('I control')} onPress={() => control(true)} />
          </View>
        )}
        {mine && <>
          <View style={styles.row}>
            <Field code label={t('Type on the computer')} placeholder={t('Type on the computer')} value={text} onChangeText={setText} submitBehavior="submit" style={styles.field}
              onSubmitEditing={() => {
                send(...textInputs(text))
                setText('')
              }} />
          </View>
          <View style={styles.row}>
            <Button kind="raised" size="small" label="Enter" onPress={() => send({ action: 'key', key: 'Enter' })} />
            <Button kind="raised" size="small" label="⌫" about={t('Delete a character')} onPress={() => send({ action: 'key', key: 'Backspace' })} />
            <Button kind="raised" size="small" label="Esc" onPress={() => send({ action: 'key', key: 'Escape' })} />
            <View style={styles.space} />
            <Round kind="soft" icon="chevronUp" label={t('Scroll up')} onPress={() => send({ action: 'scroll', ...last, steps: -SCROLL })} />
            <Round kind="soft" icon="chevronDown" label={t('Scroll down')} onPress={() => send({ action: 'scroll', ...last, steps: SCROLL })} />
          </View>
        </>}
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  fill: { width: '100%', height: '100%' },
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.raised },
  controls: { gap: 10, paddingHorizontal: side, paddingTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  field: { flex: 1 },
  space: { flex: 1 },
})
