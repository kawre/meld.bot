import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { drawings } from '../../src/design/drawings'
import { fade } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { hexOf, ICONS, markOf, nameOfIcon, nameOfTone, TONES } from '../../src/lib/marks'
import type { ThreadLook } from '../../src/types'
import { colors } from './theme'
import { Press } from './ui/Press'

const Glyph = ({ icon, size, color }: { icon: string; size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d={drawings[icon] ?? drawings.chat} stroke={color} strokeWidth={size < 15 ? 2.25 : 2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
)

/** What a thread is recognized by everywhere: its icon on a tile of its colour. */
export function ThreadIcon({ look, size }: { look: ThreadLook; size: number }) {
  const { icon, color } = markOf(look)
  return (
    <View accessible={false} style={[styles.tile, { width: size, height: size, borderRadius: size * 0.3, backgroundColor: fade(hexOf(color), 0.2) }]}>
      <Glyph icon={icon} size={Math.round(size * 0.54)} color={hexOf(color)} />
    </View>
  )
}

type Props = { icon: string; color: string; onChange(look: { icon?: string; color?: string }): void }

/** The colour and icon of a thread, in rows that move sideways so that they stay short. */
export function LookPicker({ icon, color, onChange }: Props) {
  const { width } = useWindowDimensions()
  const lines = Math.ceil(ICONS.length / Math.max(1, Math.floor((width * 1.8) / CELL)))
  return (
    <View style={styles.picker}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={t('Color')} contentContainerStyle={styles.tones}>
        {TONES.map((tone) => (
          <Press key={tone} label={nameOfTone(tone)} selected={tone === color} hitSlop={5} style={[styles.ring, { borderColor: tone === color ? hexOf(tone) : 'transparent' }]} onPress={() => onChange({ color: tone })}>
            <View style={[styles.tone, { backgroundColor: hexOf(tone) }]} />
          </Press>
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={t('Icon')}>
        <View style={[styles.icons, { height: lines * CELL }]}>
          {ICONS.map((one) => (
            <Press key={one} label={nameOfIcon(one)} selected={one === icon} style={[styles.cell, one === icon && { backgroundColor: fade(hexOf(color), 0.2) }]} onPress={() => onChange({ icon: one })}>
              <Glyph icon={one} size={21} color={one === icon ? hexOf(color) : colors.muted} />
            </Press>
          ))}
        </View>
      </ScrollView>
    </View>
  )
}

const CELL = 46
const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
  picker: { alignSelf: 'stretch', gap: 14 },
  tones: { gap: 8, paddingHorizontal: 2 },
  ring: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 2 },
  tone: { width: 26, height: 26, borderRadius: 13 },
  icons: { flexWrap: 'wrap', flexDirection: 'column' },
  cell: { width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center', borderRadius: 13, borderCurve: 'continuous' },
})
