import { StyleSheet, View } from 'react-native'
import { radius } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import type { Chat } from '../../src/types'
import { Button } from './ui/Button'
import { Glass } from './ui/Glass'
import { Label } from './ui/Label'
import { Round } from './ui/Round'

export function Renamed({ chat, onUndo, onKeep }: { chat: Chat; onUndo(): void; onKeep(): void }) {
  if (!chat.renamed) return null
  return (
    <View style={styles.seat}>
      <Glass style={styles.box}>
        <View style={styles.line}>
          <View style={styles.text} accessible accessibilityLiveRegion="polite">
            <Label kind="subheadline" numberOfLines={2} style={styles.name}>{t('New name: {title}', { title: chat.title })}</Label>
            <Label kind="footnote" muted numberOfLines={2}>{t('Before: {title}', { title: chat.renamed.from })}</Label>
          </View>
          <Button kind="soft" size="small" label={t('Undo')} onPress={onUndo} />
          <Round kind="plain" size="small" icon="close" label={t('Keep the new name')} onPress={onKeep} />
        </View>
      </Glass>
    </View>
  )
}

const styles = StyleSheet.create({
  seat: { paddingBottom: 6 },
  box: { overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingLeft: 14, paddingRight: 10, paddingVertical: 6 },
  text: { flex: 1 },
  name: { fontWeight: '600' },
})
