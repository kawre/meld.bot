import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { T3_CODE } from '../../src/design/brands'
import { colors } from './theme'
import { Icon } from './ui/Icon'

/** What a task runs in: a workflow, or another program with coding agents. */
export function ToolIcon({ workflow, kind, size = 28 }: { workflow?: string; kind?: string; size?: number }) {
  const logo = !workflow && kind === 't3code'
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.3 }, logo && styles.logo]}>
      {logo
        ? <Svg width={size} height={size} viewBox="0 0 128 128"><Path d={T3_CODE} fill={colors.paper} /></Svg>
        : <Icon name={workflow ? 'workflow' : 'command'} size={Math.round(size * 0.56)} fixed />}
    </View>
  )
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge, backgroundColor: colors.active },
  logo: { borderWidth: 0, backgroundColor: colors.ink },
})
