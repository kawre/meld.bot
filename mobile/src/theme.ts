import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { Platform, type TextStyle } from 'react-native'
import { palette, signal, type as text } from '../../src/design/tokens'
import { isDark } from './look'

// The values are shared with the computer: src/design/tokens.ts. Only what depends on the phone is here.

/** The theme does not change while the app runs (look.ts). */
const surfaces = isDark
  ? { paper: '#000000', raised: '#1c1c1e', mine: '#106ada', ink: '#f9f9fb', muted: '#aaaab1', edge: '#48484a', line: '#38383a', pressed: '#323236' }
  : { paper: '#f2f2f7', raised: '#ffffff', mine: '#076bdf', ink: '#111114', muted: '#686870', edge: '#c7c7cc', line: '#d9d9df', pressed: '#e9edf3' }
export const colors = {
  ...palette[isDark ? 'dark' : 'light'], ...signal, ...surfaces,
  canvas: isDark ? '#000000' : '#ffffff',
  incoming: isDark ? '#262629' : '#eeeef2',
  tint: isDark ? '#61afff' : '#0064d4',
  fill: isDark ? '#242427' : '#f0f0f3',
  tertiary: isDark ? '#77777e' : '#aeaeb5',
  recording: isDark ? '#ff6961' : '#d72b30',
  online: isDark ? '#35d46b' : '#198745',
}
export const tile = {
  blue: '#087df0', indigo: '#5856d6', violet: '#9853db', red: '#ed424a',
  green: '#25a65b', orange: '#f48a12', slate: '#747e90',
}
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
