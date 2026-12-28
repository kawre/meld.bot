import { ActivityIndicator, StyleSheet } from 'react-native'
import type { ButtonProps } from '../../../src/design/contract'
import { control, fade, veil } from '../../../src/design/tokens'
import { colors } from '../theme'
import { Icon, type IconName } from './Icon'
import { Label } from './Label'
import { Press, type PressExtras } from './Press'

const icons = { tiny: 13, small: 14, medium: 16, large: 19 }

/** A button with a label. A large one takes the full width, smaller ones as much as the label. */
export function Button({ label, about = label, icon, lead, trail, kind = 'strong', size = 'large', danger, busy, disabled, style, ...rest }: ButtonProps<IconName> & PressExtras & { danger?: boolean }) {
  const color = danger ? colors.danger : kind === 'strong' ? colors.paper : colors.ink
  const height = control[size]
  const big = size === 'large'
  const around = big ? 24 : size === 'medium' ? 18 : 14
  return (
    <Press
      label={about}
      busy={busy}
      disabled={disabled || busy}
      style={[
        styles.button,
        { minHeight: height, borderRadius: height / 2, paddingRight: around, paddingLeft: lead === undefined ? around : 6 },
        big && styles.big,
        lead !== undefined && styles.led,
        styles[kind],
        style,
      ]}
      {...rest}
    >
      {busy ? <ActivityIndicator color={color} /> : icon ? <Icon name={icon} size={icons[size]} color={color} /> : lead}
      <Label kind={big ? 'headline' : 'subheadline'} numberOfLines={big ? undefined : 1} maxFontSizeMultiplier={big ? undefined : 1.4} style={[styles.label, !big && styles.light, { color }]}>
        {label}
      </Label>
      {trail}
    </Press>
  )
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 1, gap: 6 },
  big: { alignSelf: 'stretch', gap: 8 },
  led: { gap: 4 },
  label: { flexShrink: 1, textAlign: 'center' },
  light: { fontWeight: '500' },
  strong: { backgroundColor: colors.ink },
  raised: { backgroundColor: colors.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge },
  // It lies on glass, which is lighter than the regular background.
  soft: { backgroundColor: fade(colors.ink, veil.firm) },
  quiet: {},
})
