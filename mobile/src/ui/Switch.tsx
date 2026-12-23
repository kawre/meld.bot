import { StyleSheet, Switch as SystemSwitch, View } from 'react-native'
import type { SwitchProps } from '../../../src/design/contract'
import { row } from '../../../src/design/tokens'
import { Label } from './Label'

/** A switch with a label. */
export function Switch({ label, note, value, onChange }: SwitchProps & { value: boolean; onChange(value: boolean): void }) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Label>{label}</Label>
        {note && <Label kind="footnote" muted>{note}</Label>}
      </View>
      <SystemSwitch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: row.phone.large },
  text: { flex: 1, gap: 2 },
})
