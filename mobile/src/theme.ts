import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { Platform, type TextStyle } from 'react-native'

/** Ta sama ciemna paleta co na komputerze (src/styles.css). */
/** Odstęp pływających przycisków od boku ekranu. */
export const SIDE = 16

export const colors = {
  paper: '#121212',
  ink: '#f5f5f5',
  muted: '#9a9a9a',
  raised: '#1f1f1f',
  mine: '#3c3c3c',
  pressed: '#303030',
  active: '#202020',
  line: '#292929',
  edge: '#393939',
  error: '#ff8a80',
  /** Gwiazdka szefa. */
  star: '#f69412',
  /** Systemowa czerwień usuwania. */
  danger: '#ff453a',
}

/** Style tekstu z iOS; nazwy są te same, więc Dynamic Type skaluje każdy z nich po swojemu. */
export const type = {
  title1: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: '600' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 23 },
  subheadline: { fontSize: 15, lineHeight: 20 },
  footnote: { fontSize: 13, lineHeight: 18 },
  caption1: { fontSize: 12, lineHeight: 16 },
} satisfies Record<string, TextStyle>

export const isIOS = Platform.OS === 'ios'
/** Liquid Glass jest od iOS 26; wcześniej i na Androidzie zastępują go zwykłe tła. */
export const hasGlass = isIOS && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()
