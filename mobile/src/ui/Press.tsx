import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import type { PressProps } from '../../../src/design/contract'
import { opacity } from '../../../src/design/tokens'
import { colors, hasGlass } from '../theme'

export type PressExtras = Omit<PressableProps, keyof PressProps | 'style' | 'accessibilityLabel' | 'accessibilityState' | 'accessibilityRole'> & {
  onPress?(): void
  style?: StyleProp<ViewStyle>
  role?: 'button' | 'menuitem'
  selected?: boolean
  expanded?: boolean
  busy?: boolean
  /** Naciśnięty przygasa, wiersz dostaje tło, a szkło reaguje samo (starszy system bez szkła też przygasa). */
  feedback?: 'dim' | 'fill' | 'glass' | 'none'
}

export function Press({ label, disabled, selected, expanded, busy, role = 'button', feedback = 'dim', style, ...rest }: PressProps & PressExtras) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected, expanded, busy }}
      disabled={disabled}
      style={({ pressed }) => [
        style,
        disabled && { opacity: opacity.disabled },
        pressed && (feedback === 'dim' || (feedback === 'glass' && !hasGlass)) && { opacity: opacity.pressed },
        pressed && feedback === 'fill' && { backgroundColor: colors.pressed },
      ]}
      {...rest}
    />
  )
}
