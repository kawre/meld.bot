import { StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import { inLine } from '../../src/lib/threads'
import type { Chat } from '../../src/types'
import { colors } from './theme'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { Round } from './ui/Round'

/** The passage a thread was opened from. */
export function Quote({ text, onDrop }: { text: string; onDrop?(): void }) {
  return (
    <View style={styles.quote}>
      <Label kind="subheadline" muted numberOfLines={6} style={styles.text}>{inLine(text)}</Label>
      {onDrop && <Round icon="close" label={t('Leave this out')} onPress={onDrop} />}
    </View>
  )
}

/** The top of a side thread: where it comes from and what went along. */
export function Origin({ chat, source, onSource }: { chat: Chat; source?: string; onSource?(): void }) {
  const { origin, former } = chat
  const line = source ? t('Thread from: {title}', { title: source }) : former ? t('Once a chat with {name}', { name: former }) : t('Side thread')
  const about = <>
    <Icon name="fromMain" size={13} color={colors.muted} />
    <Label kind="footnote" muted numberOfLines={1} style={styles.text}>{line}</Label>
  </>
  return (
    <View style={styles.root}>
      {source && onSource ? <Press label={line} hitSlop={10} style={styles.line} onPress={onSource}>{about}</Press> : <View style={styles.line}>{about}</View>}
      {origin?.text && <Quote text={origin.text} />}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: 8, paddingBottom: 10 },
  line: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, paddingHorizontal: 14 },
  quote: { flexDirection: 'row', alignItems: 'flex-start', alignSelf: 'stretch', gap: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.line },
  text: { flexShrink: 1 },
})
