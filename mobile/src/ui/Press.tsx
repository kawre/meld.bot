import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import type { PressProps } from '../../../src/design/contract'
import { opacity } from '../../../src/design/tokens'
import { colors, hasGlass } from '../theme'

export type PressExtras = Omit<PressableProps, keyof PressProps | 'style' | 'accessibilityLabel' | 'accessibilityState' | 'accessibilityRole'> & {
  onPress?: PressableProps['onPress']
  style?: StyleProp<ViewStyle>
  role?: 'button' | 'menuitem' | 'checkbox'
  checked?: boolean
  selected?: boolean
  expanded?: boolean
  busy?: boolean
  /** Dims when pressed; a row gets a background, and glass reacts by itself (an older system without glass dims too). */
  feedback?: 'dim' | 'fill' | 'glass' | 'none'
}

export function Press({ label, disabled, selected, checked, expanded, busy, role = 'button', feedback = 'dim', style, ...rest }: PressProps & PressExtras) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected, checked, expanded, busy }}
      disabled={disabled}
      style={({ pressed }) => [
        style,
        disabled && !busy && { opacity: opacity.disabled },
        pressed && (feedback === 'dim' || (feedback === 'glass' && !hasGlass)) && { opacity: opacity.pressed },
        pressed && feedback === 'fill' && { backgroundColor: colors.pressed },
      ]}
      {...rest}
    />
  )
}
