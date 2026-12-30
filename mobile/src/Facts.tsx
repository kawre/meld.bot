import { StyleSheet, View } from 'react-native'
import { side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { groupFacts, sourceOf } from '../../src/lib/facts'
import type { Chat, Fact } from '../../src/types'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

type Props = { facts: Fact[]; chats: Chat[]; busy?: boolean; onForget(facts: string[]): void; onSource?(chat: string): void }

export function Facts({ facts, chats, busy, onForget, onSource }: Props) {
  return groupFacts(facts).map(({ under, facts }) => (
    <View key={under} style={styles.group}>
      {under !== '' && <Label kind="subheadline" muted accessibilityRole="header">{under}</Label>}
      <Card divided>
        {facts.map((fact) => {
          const source = sourceOf(fact, chats)
          const about = source && [source.label, source.others > 0 && t('and {count} more', { count: source.others })].filter(Boolean).join(' ')
          return (
            <View key={fact.text} style={styles.row}>
              <View style={styles.text}>
                <Label>{fact.text}</Label>
                {about && (source.chat && onSource
                  ? <Press label={`${t('Show where it was said')}. ${about}`} hitSlop={10} onPress={() => onSource(source.chat!)}><Label kind="footnote" style={styles.source}>{about}</Label></Press>
                  : <Label kind="footnote" muted>{about}</Label>)}
              </View>
              <Press label={t('Forget: {fact}', { fact: fact.text })} disabled={busy} hitSlop={12} onPress={() => onForget([fact.text])}>
                <Icon name="remove" size={18} color={colors.muted} />
              </Press>
            </View>
          )
        })}
      </Card>
    </View>
  ))
}

export function Forgotten({ count, busy, onUndo }: { count?: number; busy?: boolean; onUndo(): void }) {
  if (count === undefined) return null
  return (
    <View style={styles.forgotten} accessibilityLiveRegion="polite">
      <Label kind="subheadline" muted>{count > 1 ? t('Forgotten facts: {count}', { count }) : t('Forgotten')}</Label>
      <Button kind="raised" size="small" icon="undo" label={t('Undo')} disabled={busy} onPress={onUndo} />
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: side, paddingVertical: 11 },
  text: { flex: 1, gap: 3 },
  source: { color: colors.tint },
  forgotten: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
})
