import { StyleSheet, View } from 'react-native'
import { radius } from '../../src/design/tokens'
import { pendingOf } from '../../src/lib/pending'
import type { Message, Turn } from '../../src/types'
import { colors } from './theme'
import { Glass } from './ui/Glass'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

type Props = { messages?: Message[]; turn?: Turn; onShow(id: string): void }

export function PendingChoice({ messages, turn, onShow }: Props) {
  const pending = pendingOf(messages, turn)
  if (!pending) return null
  const { id, label, question } = pending
  return (
    <View style={styles.seat}>
      <Glass style={styles.box}>
        <Press label={`${label}. ${question}`} style={styles.line} onPress={() => onShow(id)}>
          <Icon name="question" size={18} color={colors.accent} />
          <View style={styles.text}>
            <Label kind="subheadline" numberOfLines={1} style={styles.name}>{label}</Label>
            <Label kind="footnote" muted numberOfLines={1}>{question}</Label>
          </View>
          <Icon name="chevronUp" size={12} color={colors.muted} />
        </Press>
      </Glass>
    </View>
  )
}

const styles = StyleSheet.create({
  seat: { paddingBottom: 6 },
  box: { overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, paddingVertical: 6 },
  text: { flex: 1 },
  name: { fontWeight: '600' },
})
