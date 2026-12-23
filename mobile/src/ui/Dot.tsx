import { View } from 'react-native'
import type { DotProps } from '../../../src/design/contract'
import { dot } from '../../../src/design/tokens'
import { colors } from '../theme'

/** A status dot. */
export const Dot = ({ color = colors.accent }: DotProps) => (
  <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />
)
