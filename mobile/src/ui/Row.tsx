import { StyleSheet, View } from 'react-native'
import type { RowProps } from '../../../src/design/contract'
import { row, side } from '../../../src/design/tokens'
import { colors } from '../theme'
import { Icon, type IconName } from './Icon'
import { Label } from './Label'
import { Press, type PressExtras } from './Press'

type Props = RowProps<IconName> & PressExtras & {
  label?: string
  disabled?: boolean
  /** `medium` in menus and pick lists, `large` with a face or a note. */
  size?: 'medium' | 'large'
  separated?: boolean
  danger?: boolean
}

/** A clickable row of a list or menu. The selected one has a check mark. */
export function Row({ title, note, icon, lead, trail, selected, size = 'large', separated, danger, children, style, ...rest }: Props) {
  return (
    <Press selected={selected} feedback="fill" style={[styles.row, { minHeight: row.phone[size] }, style]} {...rest}>
      {separated && <View style={[styles.separator, { left: icon ? side + 32 : lead ? side + 42 : side }]} />}
      {icon ? <Icon name={icon} size={20} color={danger ? colors.danger : colors.tint} /> : lead}
      {children ?? (
        <View style={styles.text}>
          <Label numberOfLines={2} style={danger && { color: colors.danger }}>{title}</Label>
          {note && <Label kind="subheadline" muted numberOfLines={2}>{note}</Label>}
        </View>
      )}
      {trail}
      {selected && <Icon name="check" size={17} color={colors.tint} bold />}
    </Press>
  )
}

const styles = StyleSheet.create({
  separator: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: side, paddingVertical: 10 },
  text: { flex: 1, gap: 3 },
})
