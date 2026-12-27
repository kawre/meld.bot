import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { round, side } from '../../../src/design/tokens'
import { colors, isIOS } from '../theme'
import { useInsets } from './insets'
import { Shade } from './Shade'

/** Distance of the top row from the clock. */
export const barGap = 4
/** The top row including its distance. */
export const barHeight = barGap + round.float.box
/** Distance of the list from the top. iPhone moves content away from the clock by itself, Android does not. */
export const listTop = (safeTop: number) => barHeight + 8 + (isIOS ? 0 : safeTop)

type Props = { canvas?: boolean; children: ReactNode; /** A row with the name and buttons. The list starts below it and fades when scrolled. */ bar?: ReactNode }

/** A tab. It draws the top row itself, because the system bar cannot stretch the search. */
export function Page({ children, bar, canvas }: Props) {
  const { top } = useInsets()
  return (
    <View style={[styles.root, canvas && { backgroundColor: colors.canvas }]}>
      {children}
      {bar ? <Shade canvas={canvas} at="title" height={top + barHeight + 16} /> : <Shade canvas={canvas} height={top + 8} />}
      {bar && <View style={[styles.bar, { top: top + barGap }]} pointerEvents="box-none">{bar}</View>}
    </View>
  )
}

/** Shared settings of lists below the top row. The system keeps the content away from the bottom bar. */
export function usePageList(withBar = true) {
  const { top } = useInsets()
  return {
    contentInsetAdjustmentBehavior: 'automatic',
    contentContainerStyle: { paddingTop: listTop(top) - (withBar ? 0 : barHeight), paddingBottom: 8 },
  } as const
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  bar: { position: 'absolute', left: side, right: side },
})
