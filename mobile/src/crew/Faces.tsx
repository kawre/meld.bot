import { StyleSheet } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { Face } from '../Face'
import { Label } from '../ui/Label'

const appear = FadeIn.duration(180)

/** Small agent faces next to the name of a group whose rows are hidden; a number covers the rest. */
export function Faces({ agents, most = 5 }: { agents: string[]; most?: number }) {
  if (agents.length === 0) return null
  return (
    <Animated.View entering={appear} style={styles.root}>
      {agents.slice(0, most).map((id) => <Face key={id} agent={id} size={24} variant="flat" />)}
      {agents.length > most && <Label kind="subheadline" muted>+{agents.length - most}</Label>}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: 4 },
})
