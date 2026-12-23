import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { spinnerDelay } from '../../../src/design/tokens'
import type { SpinnerProps } from '../../../src/design/contract'
import { colors } from '../theme'

/** Something is on its way. Shows only after a moment, so that quick answers do not flash. */
export function Spinner({ label, size = 'small' }: SpinnerProps) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), spinnerDelay)
    return () => clearTimeout(timer)
  }, [])
  return (
    <View style={size === 'large' && styles.large}>
      <ActivityIndicator color={colors.muted} size={size} animating={late} accessibilityLabel={label} />
    </View>
  )
}

const styles = StyleSheet.create({ large: { alignItems: 'center', paddingVertical: 48 } })
