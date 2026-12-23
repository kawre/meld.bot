import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { Platform, type TextStyle } from 'react-native'
import { palette, signal, type as text } from '../../src/design/tokens'

// Wartości są wspólne z komputerem: src/design/tokens.ts. Tu jest tylko to, co zależy od telefonu.

/** Telefon ma jeden motyw, ciemny. */
export const colors = { ...palette.dark, ...signal }
/** Style tekstu z iOS; nazwy są te same, więc Dynamic Type skaluje każdy z nich po swojemu. */
export const type = text.phone satisfies Record<string, TextStyle>

export const isIOS = Platform.OS === 'ios'
/** Liquid Glass jest od iOS 26; wcześniej i na Androidzie zastępują go zwykłe tła. */
export const hasGlass = isIOS && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()
