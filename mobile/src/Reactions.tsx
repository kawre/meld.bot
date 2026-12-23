import { StyleSheet, View } from 'react-native'
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated'
import { USER } from '../../core/reactions.js'
import { t } from '../../src/i18n'
import { agentOf, useAgents } from '../../src/lib/agents'
import { ask } from './ask'
import { colors } from './theme'
import type { HeldAction } from './ui/held-types'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

/** The part of a bubble's long-press menu that reacts to it. */
export const reactionMenu = (common: string[], current: string | undefined, onPick: (emoji: string) => void): HeldAction => ({
  title: t('React'),
  icon: 'react',
  row: true,
  items: [
    ...common.map((emoji) => ({ title: emoji, checked: emoji === current, onPress: () => onPick(emoji) })),
    { title: t('Other emoji'), icon: 'add', onPress: () => ask({ title: t('Other emoji'), action: t('React'), onAnswer: onPick }) },
  ],
})

type Props = {
  reactions: Record<string, string>
  /** Reactions that were there when the bubble appeared; only later ones move. */
  had?: Record<string, string>
  /** Missing when the message cannot be changed. */
  onRemove?(emoji: string): void
}

/** Small pills on the lower edge of a bubble. */
export function Pills({ reactions, had, onRemove }: Props) {
  const agents = useAgents()
  const still = useReducedMotion()
  return (
    <View style={styles.pills}>
      {Object.entries(reactions).map(([who, emoji]) => {
        const label = who !== USER ? t('{name} reacted {emoji}', { name: agentOf(agents, who).name, emoji })
          : onRemove ? t('Your reaction {emoji}. Remove it', { emoji }) : t('Your reaction {emoji}', { emoji })
        return (
          <Animated.View key={who + emoji} entering={still || had?.[who] === emoji ? undefined : ZoomIn.duration(200)}>
            {who === USER && onRemove ? (
              <Press label={label} hitSlop={8} style={styles.pill} onPress={() => onRemove(emoji)}>
                <Label kind="subheadline">{emoji}</Label>
              </Press>
            ) : (
              <View style={styles.pill} accessible accessibilityRole="image" accessibilityLabel={label}>
                <Label kind="subheadline">{emoji}</Label>
              </View>
            )}
          </Animated.View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  // Over the bubble's lower padding, so no text is covered; in the flow, so nothing below is either.
  pills: { flexDirection: 'row', gap: 4, marginTop: -8, paddingHorizontal: 10 },
  pill: { minWidth: 34, height: 26, borderRadius: 13, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.edge },
})
