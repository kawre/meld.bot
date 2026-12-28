import { Children, Fragment, isValidElement, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { radius, side } from '../../../src/design/tokens'
import { colors } from '../theme'

/** Rows gathered on one raised surface. */
export function Card({ children, divided }: { children: ReactNode; divided?: boolean }) {
  return (
    <View style={styles.root}>
      {divided ? Children.toArray(children).map((child, index) => (
        <Fragment key={isValidElement(child) ? child.key : index}>
          {index > 0 && <View style={styles.line} />}
          {child}
        </Fragment>
      )) : children}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge, backgroundColor: colors.raised },
  line: { height: StyleSheet.hairlineWidth, marginHorizontal: side, backgroundColor: colors.line },
})
