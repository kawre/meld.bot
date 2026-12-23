import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { round, side } from '../../../src/design/tokens'
import { colors, isIOS } from '../theme'
import { Shade } from './Shade'

/** Odstęp górnego rzędu od zegara. */
export const barGap = 4
/** Górny rząd razem z odstępem. */
export const barHeight = barGap + round.float.box
/** Odstęp listy od góry. iPhone sam odsuwa treść od zegara, Android nie. */
export const listTop = (safeTop: number) => barHeight + 8 + (isIOS ? 0 : safeTop)

type Props = { children: ReactNode; /** Rząd z nazwą i przyciskami. Lista zaczyna się pod nim, a przewijana gaśnie. */ bar?: ReactNode }

/** Zakładka. Górny rząd rysuje sama, bo systemowy pasek nie umie rozciągnąć szukania. */
export function Page({ children, bar }: Props) {
  const { top } = useSafeAreaInsets()
  return (
    <View style={styles.root}>
      {children}
      {bar ? <Shade at="title" height={top + barHeight + 16} /> : <Shade height={top + 8} />}
      {bar && <View style={[styles.bar, { top: top + barGap }]} pointerEvents="box-none">{bar}</View>}
    </View>
  )
}

/** Wspólne ustawienia list pod górnym rzędem. Od dolnego paska odsuwa treść system. */
export function usePageList() {
  const { top } = useSafeAreaInsets()
  return {
    contentInsetAdjustmentBehavior: 'automatic',
    contentContainerStyle: { paddingTop: listTop(top), paddingBottom: 8 },
  } as const
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  bar: { position: 'absolute', left: side, right: side },
})
