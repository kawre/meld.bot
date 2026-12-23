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
  danger?: boolean
}

/** A clickable row of a list or menu. The selected one has a check mark. */
export function Row({ title, note, icon, lead, trail, selected, size = 'large', danger, children, style, ...rest }: Props) {
  return (
    <Press selected={selected} feedback="fill" style={[styles.row, { minHeight: row.phone[size] }, style]} {...rest}>
      {icon ? <Icon name={icon} size={20} color={danger ? colors.danger : colors.muted} /> : lead}
      {children ?? (
        <View style={styles.text}>
          <Label numberOfLines={note ? 1 : 2} style={[size === 'large' && styles.title, danger && { color: colors.danger }]}>{title}</Label>
          {note && <Label kind="subheadline" muted numberOfLines={2}>{note}</Label>}
        </View>
      )}
      {trail}
      {selected && <Icon name="check" size={17} />}
    </Press>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: side + 4, paddingVertical: 6 },
  text: { flex: 1, gap: 1 },
  title: { fontWeight: '500' },
})
