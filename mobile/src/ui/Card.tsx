import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { radius } from '../../../src/design/tokens'
import { colors } from '../theme'

/** Wiersze zebrane na jednej uniesionej powierzchni. */
export const Card = ({ children }: { children: ReactNode }) => <View style={styles.root}>{children}</View>

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: colors.raised },
})
