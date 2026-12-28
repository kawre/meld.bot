import { StyleSheet, View } from 'react-native'
import type { RoundProps } from '../../../src/design/contract'
import { fade, round, veil } from '../../../src/design/tokens'
import { colors } from '../theme'
import { Dot } from './Dot'
import { Glass } from './Glass'
import { BarIcon, Icon, type IconName } from './Icon'
import { Press, type PressExtras } from './Press'
import { Spinner } from './Spinner'

type Props = RoundProps<IconName> & PressExtras & {
  /** Something is on: the button has a dot. */
  marked?: boolean
}

/** A round button with just an icon. `floating` is made of glass, like the system buttons in a chat. */
export function Round({ icon, label, kind = 'floating', size = kind === 'floating' ? 'float' : 'large', marked, busy, disabled, style, ...rest }: Props) {
  const { box, icon: glyph } = round[size]
  const slop = Math.max(0, (round.float.box - box) / 2)
  const shape = { width: box, height: box, borderRadius: box / 2, alignItems: 'center', justifyContent: 'center' } as const
  if (kind === 'floating') {
    return (
      <Press label={label} selected={marked} disabled={disabled} hitSlop={slop} feedback="glass" style={style} {...rest}>
        <Glass style={shape}>
          {size === 'float' ? <BarIcon name={icon} /> : <Icon name={icon} size={glyph} fixed />}
          {marked && <View style={styles.mark}><Dot /></View>}
        </Glass>
      </Press>
    )
  }
  return (
    <Press label={label} hitSlop={slop} disabled={disabled || busy} busy={busy} style={[shape, styles[kind], style]} {...rest}>
      {busy ? <Spinner /> : <Icon name={icon} size={glyph} color={kind === 'strong' ? colors.paper : kind === 'plain' ? colors.muted : colors.ink} bold={kind === 'strong'} />}
    </Press>
  )
}

const styles = StyleSheet.create({
  plain: {},
  soft: { backgroundColor: fade(colors.ink, veil.firm) },
  strong: { backgroundColor: colors.ink },
  mark: { position: 'absolute', top: 4, right: 4, borderRadius: 6, borderWidth: 2, borderColor: colors.raised },
})
