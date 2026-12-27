import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { Platform, type TextStyle } from 'react-native'
import { palette, signal, type as text } from '../../src/design/tokens'
import { isDark } from './look'

// The values are shared with the computer: src/design/tokens.ts. Only what depends on the phone is here.

/** The theme does not change while the app runs (look.ts). */
const surfaces = isDark
  ? { paper: '#121315', raised: '#1e2024', mine: '#303848', ink: '#f4f5f7', muted: '#a5abb5', edge: '#393d45', line: '#2c2f35', pressed: '#343840' }
  : { paper: '#f8f9fb', raised: '#ffffff', mine: '#e5ebf5', ink: '#191d25', muted: '#606878', edge: '#d8dce4', line: '#e5e8ee', pressed: '#e9edf3' }
export const colors = { ...palette[isDark ? 'dark' : 'light'], ...signal, ...surfaces }
export const scheme = isDark ? 'dark' : 'light'
/** Text styles from iOS; the names are the same, so Dynamic Type scales each in its own way. */
export const type = text.phone satisfies Record<string, TextStyle>

export const isIOS = Platform.OS === 'ios'
/** Liquid Glass exists since iOS 26; earlier and on Android plain backgrounds replace it. */
export const hasGlass = isIOS && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()
