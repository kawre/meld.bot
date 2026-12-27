import { StyleSheet, Switch as SystemSwitch, View } from 'react-native'
import type { SwitchProps } from '../../../src/design/contract'
import { row } from '../../../src/design/tokens'
import { Press } from './Press'
import { Label } from './Label'

/** A switch with a label. */
export function Switch({ label, note, value, onChange }: SwitchProps & { value: boolean; onChange(value: boolean): void }) {
  return (
    <View style={styles.row}>
      <Press accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.text} onPress={() => onChange(!value)}>
        <Label>{label}</Label>
        {note && <Label kind="footnote" muted>{note}</Label>}
      </Press>
      <SystemSwitch accessibilityLabel={label} accessibilityHint={note} hitSlop={7} value={value} onValueChange={onChange} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: row.phone.large },
  text: { flex: 1, gap: 2, minHeight: 44, justifyContent: 'center' },
})
