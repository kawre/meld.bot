import { type ReactNode, useEffect, useState } from 'react'
import { Keyboard, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { round } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { Field } from './Field'
import { Glass } from './Glass'
import { BarIcon } from './Icon'
import { Press } from './Press'

const ROUND = round.float.box

type Props = { label: string; value: string; onChange(text: string): void; /** The rest of the row; the expanded field replaces it. */ children?: ReactNode }

/** A glass circle with a magnifier that stretches into a search field when tapped. */
export function SearchField({ label, value, onChange, children }: Props) {
  const [open, setOpen] = useState(Boolean(value))
  const [full, setFull] = useState(ROUND)
  const spread = useSharedValue(value ? 1 : 0)
  useEffect(() => {
    spread.value = withSpring(open ? 1 : 0, { duration: 380, dampingRatio: 0.86 })
  }, [open])
  const shape = useAnimatedStyle(() => ({ width: ROUND + (full - ROUND) * spread.value }))
  function close() {
    Keyboard.dismiss()
    onChange('')
    setOpen(false)
  }
  return (
    <View style={styles.row} onLayout={event => setFull(event.nativeEvent.layout.width)} pointerEvents="box-none">
      <View style={styles.rest} pointerEvents="box-none">{!open && children}</View>
      <Animated.View style={[styles.root, shape]}>
        <Glass style={styles.glass}>
          <Press label={label} expanded={open} feedback="none" hitSlop={open ? 0 : 6} style={styles.button} onPress={() => setOpen(true)}>
            <BarIcon name="search" />
          </Press>
          {open && (
            <View style={styles.field}>
              <Field
                bare
                autoFocus
                label={label}
                placeholder={t('Search')}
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
              <Press label={t('Close search')} feedback="none" style={styles.button} onPress={close}>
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
  rest: { flex: 1, marginRight: ROUND + 10 },
  // The field stretches over the rest of the row, not next to it.
  root: { position: 'absolute', top: 0, right: 0, height: ROUND },
  glass: { flex: 1, flexDirection: 'row', overflow: 'hidden', borderRadius: ROUND / 2 },
  button: { width: ROUND, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, flexDirection: 'row' },
  input: { flex: 1, paddingVertical: 0 },
})
