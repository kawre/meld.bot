import { Pressable, StyleSheet, View } from 'react-native'
import { Glass } from './Glass'
import { Icon, type IconName } from './Icon'
import { colors } from './theme'

/** Tyle mają systemowe przyciski w górnym pasku. */
export const ROUND = 44
const GLYPH = 20

type Props = { icon: IconName; label: string; /** Coś jest włączone: przycisk ma kropkę. */ marked?: boolean; onPress(): void }

/** Okrągły przycisk ze szkła, jak systemowe przyciski w rozmowie. */
export function Round({ icon, label, marked, onPress }: Props) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: marked }} hitSlop={6} onPress={onPress}>
      <Glass style={styles.round}>
        <RoundIcon name={icon} />
        {marked && <View style={styles.dot} />}
      </Glass>
    </Pressable>
  )
}

export function RoundIcon({ name }: { name: IconName }) {
  return <Icon name={name} size={GLYPH} fixed />
}

const styles = StyleSheet.create({
  round: { width: ROUND, height: ROUND, borderRadius: ROUND / 2, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 10, right: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.star },
})
