import { StyleSheet, Switch as SystemSwitch, View } from 'react-native'
import type { SwitchProps } from '../../../src/design/contract'
import { row, side } from '../../../src/design/tokens'
import { colors, isIOS } from '../theme'
import { Label } from './Label'

/** A switch with a label. */
export function Switch({ label, note, value, onChange, inset }: SwitchProps & { inset?: boolean; value: boolean; onChange(value: boolean): void }) {
  return (
    <View style={[styles.row, inset && styles.inset]}>
      <View style={styles.text}>
        <Label>{label}</Label>
        {note && <Label kind="footnote" muted>{note}</Label>}
      </View>
      <SystemSwitch accessibilityLabel={label} thumbColor={isIOS ? undefined : colors.white} trackColor={{ true: colors.tint }} value={value} onValueChange={onChange} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: row.phone.large },
  inset: { paddingHorizontal: side, paddingVertical: 12 },
  text: { flex: 1, gap: 4 },
})
