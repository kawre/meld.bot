import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { radius } from '../../../src/design/tokens'
import { colors } from '../theme'

/** Rows gathered on one raised surface. */
export const Card = ({ children }: { children: ReactNode }) => <View style={styles.root}>{children}</View>

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge, backgroundColor: colors.raised },
})
