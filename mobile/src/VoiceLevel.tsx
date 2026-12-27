import { useEffect, useState, type RefObject } from 'react'
import { StyleSheet, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { colors } from './theme'

export function VoiceLevel({ peak }: { peak: RefObject<number> }) {
  const still = useReducedMotion()
  const [width, setWidth] = useState(0)
  const count = Math.floor(width / 5)
  const [levels, setLevels] = useState<number[]>([])
  useEffect(() => {
    if (still || !count) return
    const timer = setInterval(() => {
      const level = peak.current
      peak.current = 0
      setLevels(previous => [...previous, level].slice(-count))
    }, 90)
    return () => clearInterval(timer)
  }, [count, peak, still])
  if (still) return <View style={styles.space} />
  return (
    <View pointerEvents="none" style={styles.wave} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {Array.from({ length: count }, (_, i) => {
        const level = levels[levels.length - count + i] ?? 0
        return <View key={i} style={[styles.bar, { height: 3 + level * 25, opacity: 0.32 + level * 0.68 }]} />
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  space: { flex: 1 },
  wave: { flex: 1, height: 30, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', overflow: 'hidden' },
  bar: { width: 3, borderRadius: 2, backgroundColor: colors.recording },
})
