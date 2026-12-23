import { type ReactNode, useEffect, useState } from 'react'
import { Keyboard, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { Glass } from './Glass'
import { ROUND, RoundIcon } from './Round'
import { colors, SIDE, type } from './theme'

type Props = { label: string; value: string; onChange(text: string): void; /** Przycisk po lewej; rozwinięte pole go zastępuje. */ children?: ReactNode }

/** Szklane kółko z lupą, które po dotknięciu rozciąga się w pole szukania. */
export function SearchField({ label, value, onChange, children }: Props) {
  const [open, setOpen] = useState(false)
  const { width } = useWindowDimensions()
  const spread = useSharedValue(0)
  useEffect(() => {
    spread.value = withSpring(open ? 1 : 0, { duration: 380, dampingRatio: 0.86 })
  }, [open])
  const full = width - 2 * SIDE
  const shape = useAnimatedStyle(() => ({ width: ROUND + (full - ROUND) * spread.value }))
  function close() {
    Keyboard.dismiss()
    onChange('')
    setOpen(false)
  }
  return (
    <View style={styles.row} pointerEvents="box-none">
      <View>{!open && children}</View>
      <Animated.View style={[styles.root, shape]}>
        <Glass style={styles.glass}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ expanded: open }}
            hitSlop={open ? 0 : 6}
            style={styles.button}
            onPress={() => setOpen(true)}
          >
            <RoundIcon name="search" />
          </Pressable>
          {open && (
            <View style={styles.field}>
              <TextInput
                autoFocus
                accessibilityLabel={label}
                placeholder="Szukaj"
                placeholderTextColor={colors.muted}
                selectionColor={colors.ink}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardAppearance="dark"
                returnKeyType="search"
                maxFontSizeMultiplier={1.4}
                style={styles.input}
                value={value}
                onChangeText={onChange}
                // Nic nie wpisano, więc pole nie ma po co zasłaniać listy.
                onBlur={() => {
                  if (!value.trim()) close()
                }}
              />
              <Pressable accessibilityRole="button" accessibilityLabel="Zamknij szukanie" style={styles.button} onPress={close}>
                <RoundIcon name="close" />
              </Pressable>
            </View>
          )}
        </Glass>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { height: ROUND, flexDirection: 'row', justifyContent: 'space-between' },
  // Pole rozciąga się nad przyciskiem po lewej, a nie obok niego.
  root: { position: 'absolute', top: 0, right: 0, height: ROUND },
  glass: { flex: 1, flexDirection: 'row', overflow: 'hidden', borderRadius: ROUND / 2 },
  button: { width: ROUND, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, flexDirection: 'row' },
  input: { flex: 1, paddingVertical: 0, color: colors.ink, fontSize: type.body.fontSize },
})
