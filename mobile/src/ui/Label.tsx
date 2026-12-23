import { Text, type TextProps } from 'react-native'
import { colors, type } from '../theme'

type Props = TextProps & { kind?: keyof typeof type; muted?: boolean }

/** Text in the system typeface and one of the iOS styles. */
export function Label({ kind = 'body', muted, style, ...props }: Props) {
  return <Text dynamicTypeRamp={kind} {...props} style={[type[kind], { color: muted ? colors.muted : colors.ink }, style]} />
}
