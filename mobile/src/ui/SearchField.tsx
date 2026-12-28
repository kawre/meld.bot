import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { round, side } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { easeOut } from '../replyMotion'
import { Field, type FieldHandle } from './Field'
import { Glass } from './Glass'
import { BarIcon } from './Icon'
import { Press } from './Press'

const ROUND = round.float.box

type Props = { label: string; value: string; onChange(text: string): void; /** The rest of the row; the expanded field replaces it. */ children?: ReactNode }

/** A glass circle with a magnifier that stretches into a search field when tapped. */
export function SearchField({ label, value, onChange, children }: Props) {
  const [open, setOpen] = useState(false)
  const { width } = useWindowDimensions()
  const input = useRef<FieldHandle>(null)
  const still = useReducedMotion()
  const spread = useSharedValue(0)
  useEffect(() => {
    const target = open ? 1 : 0
    spread.value = still ? target : withTiming(target, { duration: open ? 240 : 180, easing: easeOut })
  }, [open, still, spread])
  const full = width - 2 * side
  const shape = useAnimatedStyle(() => ({ width: ROUND + (full - ROUND) * spread.value }))
  function close() {
    Keyboard.dismiss()
    onChange('')
    setOpen(false)
  }
  return (
    <View style={styles.row} pointerEvents="box-none">
      <View style={styles.rest} pointerEvents="box-none">{!open && children}</View>
      <Animated.View style={[styles.root, shape]}>
        <Glass style={styles.glass}>
          <Press label={label} expanded={open} feedback="glass" style={styles.button} onPress={() => open ? input.current?.focus() : setOpen(true)}>
            <BarIcon name="search" />
          </Press>
          {open && (
            <View style={styles.field}>
              <Field
                ref={input}
                bare
                autoFocus
                label={label}
                placeholder={label}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                maxFontSizeMultiplier={1.4}
                style={styles.input}
                value={value}
                onChangeText={onChange}
                // Nothing was typed, so the field has no reason to cover the list.
                onBlur={() => {
                  if (!value.trim()) close()
                }}
              />
              <Press label={t('Close search')} style={styles.button} onPress={close}>
                <BarIcon name="close" />
              </Press>
            </View>
          )}
        </Glass>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { height: ROUND, flexDirection: 'row' },
  rest: { flex: 1 },
  // The field stretches over the rest of the row, not next to it.
  root: { position: 'absolute', top: 0, right: 0, height: ROUND },
  glass: { flex: 1, flexDirection: 'row', overflow: 'hidden', borderRadius: ROUND / 2 },
  button: { width: ROUND, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, minWidth: 0, flexDirection: 'row' },
  input: { flex: 1, minWidth: 0, paddingVertical: 0 },
})
