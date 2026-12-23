import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Shade } from './Shade'
import { colors, isIOS } from './theme'

/** Miejsce na przyciski pływające nad treścią. */
const FLOATING = 52

type Props = { children: ReactNode; /** Pływa nad treścią przy górnej krawędzi. */ floating?: ReactNode }

/** Zakładka bez nagłówka: gdzie jesteśmy, mówi dolny pasek. */
export function Page({ children, floating }: Props) {
  const { top } = useSafeAreaInsets()
  return (
    <View style={styles.root}>
      {children}
      <Shade height={top + (floating ? FLOATING + 12 : 8)} />
      {floating && <View style={[styles.floating, { top: top + 4 }]} pointerEvents="box-none">{floating}</View>}
    </View>
  )
}

/** Wspólne ustawienia list w zakładkach. iPhone sam odsuwa treść od zegara i dolnego paska, Android tylko od paska. */
export function usePageList(floating = false) {
  const { top } = useSafeAreaInsets()
  return {
    contentInsetAdjustmentBehavior: 'automatic',
    contentContainerStyle: { paddingTop: 8 + (floating ? FLOATING : 0) + (isIOS ? 0 : top), paddingBottom: 8 },
  } as const
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  floating: { position: 'absolute', left: 0, right: 0 },
})
