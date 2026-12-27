import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { palette } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { chooseLook, look } from './look'
import { colors, tile } from './theme'
import { Card } from './ui/Card'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

function Sample({ dark }: { dark: boolean }) {
  const scheme = dark ? palette.dark : palette.light
  return (
    <View style={[styles.sample, { backgroundColor: scheme.paper }]}>
      <View style={[styles.speaker, { backgroundColor: scheme.ink }]} />
      <View style={[styles.line, { backgroundColor: scheme.mine }]} />
      <View style={[styles.line, styles.reply]} />
      <View style={[styles.line, { width: 21, backgroundColor: scheme.mine }]} />
    </View>
  )
}

export function AppearancePicker() {
  const { fontScale } = useWindowDimensions()
  const stacked = fontScale > 1.25
  return (
    <Card>
      <View style={stacked ? styles.column : styles.options}>
        {(['light', 'dark', 'system'] as const).map(value => {
          const label = t(value === 'light' ? 'Light' : value === 'dark' ? 'Dark' : 'System')
          const selected = value === look
          return (
            <Press key={value} label={label} selected={selected} style={stacked ? styles.row : styles.option} onPress={() => void chooseLook(value)}>
              {!stacked && <View style={[styles.frame, selected && styles.selected]} accessible={false}>
                <Sample dark={value === 'dark'} />
                {value === 'system' && <View style={styles.split}><Sample dark /></View>}
              </View>}
              <Label kind={stacked ? 'body' : 'subheadline'} style={stacked ? styles.text : styles.caption}>{label}</Label>
              <View style={[styles.circle, selected && styles.checked]}>
                {selected && <Icon name="check" size={12} fixed color={colors.white} bold />}
              </View>
            </Press>
          )
        })}
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', paddingVertical: 18, paddingHorizontal: 6 },
  column: { paddingVertical: 4, paddingHorizontal: 16 },
  option: { alignItems: 'center', flex: 1, gap: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 48 },
  text: { flex: 1 },
  caption: { textAlign: 'center' },
  frame: { borderWidth: 2, borderColor: colors.edge, borderCurve: 'continuous', borderRadius: 13, overflow: 'hidden' },
  selected: { borderColor: colors.tint },
  sample: { width: 48, height: 70, paddingHorizontal: 5, gap: 4 },
  speaker: { alignSelf: 'center', width: 14, height: 4, borderRadius: 2, marginTop: 5, marginBottom: 5 },
  line: { height: 9, width: 27, borderRadius: 5 },
  reply: { alignSelf: 'flex-end', width: 24, backgroundColor: tile.blue },
  split: { position: 'absolute', right: 0, width: 24, overflow: 'hidden', alignItems: 'flex-end' },
  circle: { width: 21, height: 21, borderRadius: 11, borderColor: colors.edge, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  checked: { borderColor: colors.mine, backgroundColor: colors.mine },
})
