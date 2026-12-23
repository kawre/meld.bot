import { ActivityIndicator, Pressable, StyleSheet } from 'react-native'
import { Icon, type IconName } from './Icon'
import { Label } from './Label'
import { colors } from './theme'

type Props = {
  label: string
  icon?: IconName
  /** Drugi w kolejności: bez tła. */
  quiet?: boolean
  disabled?: boolean
  /** Czeka na odpowiedź serwera. */
  busy?: boolean
  onPress(): void
}

export function Button({ label, icon, quiet, disabled, busy, onPress }: Props) {
  const color = quiet ? colors.ink : colors.paper
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled || busy}
      style={({ pressed }) => [styles.button, !quiet && styles.full, (pressed || disabled) && styles.dimmed]}
      onPress={onPress}
    >
      {busy ? <ActivityIndicator color={color} /> : icon && <Icon name={icon} size={19} color={color} />}
      <Label kind="headline" style={{ color }}>{label}</Label>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, paddingHorizontal: 24, borderRadius: 25 },
  full: { backgroundColor: colors.ink },
  dimmed: { opacity: 0.4 },
})
