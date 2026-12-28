import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { Platform, type TextStyle } from 'react-native'
import { palette, signal, type as text } from '../../src/design/tokens'
import { isDark } from './look'

// The values are shared with the computer: src/design/tokens.ts. Only what depends on the phone is here.

/** The theme does not change while the app runs (look.ts). */
const surfaces = isDark
  ? {
      paper: '#121316', raised: '#1e2025', mine: '#30374a', ink: '#f4f5f8', muted: '#a7adbb',
      edge: '#3b3e48', line: '#30333b', pressed: '#343743', active: '#272a34', tint: '#b5acff', danger: '#ff827a',
    }
  : {
      paper: '#f7f8fb', raised: '#ffffff', mine: '#e4e9f8', ink: '#191d27', muted: '#606879',
      edge: '#d9dde7', line: '#e3e6ee', pressed: '#e7eaf3', active: '#edeff7', tint: '#5948b2', danger: '#bc302b',
    }
export const colors = { ...palette[isDark ? 'dark' : 'light'], ...signal, ...surfaces }
export const scheme = isDark ? 'dark' : 'light'
/** Text styles from iOS; the names are the same, so Dynamic Type scales each in its own way. */
export const type = {
  ...text.phone,
  title1: { ...text.phone.title1, letterSpacing: -0.65 },
  title3: { ...text.phone.title3, letterSpacing: -0.35 },
  headline: { ...text.phone.headline, letterSpacing: -0.2 },
  body: { ...text.phone.body, letterSpacing: -0.12 },
} satisfies Record<string, TextStyle>

export const isIOS = Platform.OS === 'ios'
/** Liquid Glass exists since iOS 26; earlier and on Android plain backgrounds replace it. */
export const hasGlass = isIOS && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()
