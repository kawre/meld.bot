import { StyleSheet, View } from 'react-native'
import { colors } from '../theme'
import { Icon } from '../ui/Icon'
import { GRIP } from './useCrewDrag'

/** Uchwyt do przeciągania. Sam gest należy do całej listy. */
export const Grip = () => <View style={styles.root} pointerEvents="none"><Icon name="grip" size={18} color={colors.muted} fixed /></View>

const styles = StyleSheet.create({ root: { width: GRIP, alignItems: 'center', justifyContent: 'center' } })
