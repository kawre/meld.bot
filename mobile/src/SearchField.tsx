import { useEffect, useState } from 'react'
import { Keyboard, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { Glass } from './Glass'
import { Icon } from './Icon'
import { colors, type } from './theme'

const SIZE = 44
const EDGE = 16

type Props = { label: string; value: string; onChange(text: string): void }

/** Szklane kółko z lupą, które po dotknięciu rozciąga się w pole szukania. */
export function SearchField({ label, value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const { width } = useWindowDimensions()
  const spread = useSharedValue(0)
  useEffect(() => {
    spread.value = withSpring(open ? 1 : 0, { duration: 380, dampingRatio: 0.86 })
  }, [open])
  const full = width - 2 * EDGE
  const shape = useAnimatedStyle(() => ({ width: SIZE + (full - SIZE) * spread.value }))
  function close() {
    Keyboard.dismiss()
    onChange('')
    setOpen(false)
  }
  return (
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
          <Icon name="search" size={18} fixed />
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
              <Icon name="close" size={15} fixed />
            </Pressable>
          </View>
        )}
      </Glass>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { height: SIZE, marginRight: EDGE, alignSelf: 'flex-end' },
  glass: { flex: 1, flexDirection: 'row', overflow: 'hidden', borderRadius: SIZE / 2 },
  button: { width: SIZE, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, flexDirection: 'row' },
  input: { flex: 1, paddingVertical: 0, color: colors.ink, fontSize: type.body.fontSize },
})
