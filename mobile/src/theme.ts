import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { Platform, type TextStyle } from 'react-native'
import { palette, signal, type as text } from '../../src/design/tokens'
import { isDark } from './look'

// The values are shared with the computer: src/design/tokens.ts. Only what depends on the phone is here.

/** The theme does not change while the app runs (look.ts). */
const surfaces = isDark
  ? { paper: '#000000', raised: '#1c1c1e', mine: '#1265ce', ink: '#f9f9fb', muted: '#aaaab1', edge: '#48484a', line: '#38383a', pressed: '#323236' }
  : { paper: '#f2f2f7', raised: '#ffffff', mine: '#0864d3', ink: '#111114', muted: '#63636b', edge: '#c7c7cc', line: '#d9d9df', pressed: '#e9edf3' }
export const colors = { ...palette[isDark ? 'dark' : 'light'], ...signal, ...surfaces, tint: isDark ? '#64adff' : '#0062cc', fill: isDark ? '#303034' : '#e6e6ec' }
export const scheme = isDark ? 'dark' : 'light'
/** Text styles from iOS; the names are the same, so Dynamic Type scales each in its own way. */
export const type = {
  ...text.phone,
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -0.75 },
  headline: { ...text.phone.headline, letterSpacing: -0.35 },
  body: { ...text.phone.body, lineHeight: 22, letterSpacing: -0.3 },
  subheadline: { ...text.phone.subheadline, letterSpacing: -0.16 },
} satisfies Record<string, TextStyle>

export const isIOS = Platform.OS === 'ios'
/** Liquid Glass exists since iOS 26; earlier and on Android plain backgrounds replace it. */
export const hasGlass = isIOS && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()
