import { StyleSheet, View } from 'react-native'
import { colors, tile } from '../theme'
import { Icon, type IconName } from './Icon'

const tones = {
  server: tile.blue, serverSettings: tile.blue, settings: tile.slate, qr: tile.indigo,
  agent: tile.blue, skill: tile.violet, token: tile.orange, workflow: tile.green,
  mic: tile.red, retry: tile.slate,
}

export function Badge({ icon }: { icon: keyof typeof tones & IconName }) {
  return (
    <View style={[styles.badge, { backgroundColor: tones[icon] }]}>
      <Icon name={icon} size={18} color={colors.white} fixed />
    </View>
  )
}

export const Disclosure = () => <Icon name="chevronRight" size={13} color={colors.tertiary} bold />

const styles = StyleSheet.create({
  badge: { width: 30, height: 30, borderRadius: 8, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
})
