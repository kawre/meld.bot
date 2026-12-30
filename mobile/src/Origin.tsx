import { StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import { inLine } from '../../src/lib/threads'
import type { Chat } from '../../src/types'
import { colors } from './theme'
import { ThreadIcon } from './ThreadIcon'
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

type Props = { chat: Chat; source?: string; onSource?(): void; onEdit(): void }

/** The top of a side thread: what it is, what it is for and what went along. */
export function Origin({ chat, source, onSource, onEdit }: Props) {
  const { title, origin, former, goal } = chat
  const empty = chat.messages.length === 0
  if (!empty && !source && !origin?.text && (!former || former === title)) return null
  const line = source ? t('Thread from: {title}', { title: source }) : former && former !== title ? t('Once a chat with {name}', { name: former }) : undefined
  const about = <>
    <Icon name="fromMain" size={13} color={colors.muted} />
    <Label kind="footnote" muted numberOfLines={1} style={styles.text}>{line}</Label>
  </>
  return (
    <View style={styles.root}>
      {empty && <Press label={`${title}, ${t('Name, icon and purpose')}`} style={styles.head} onPress={onEdit}>
        <ThreadIcon look={chat} size={64} />
        <Label kind="title3" style={styles.center}>{title}</Label>
        <Label kind="subheadline" muted style={styles.center}>{goal || t('Say what this thread is for')}</Label>
      </Press>}
      {line && (source && onSource ? <Press label={line} hitSlop={10} style={styles.line} onPress={onSource}>{about}</Press> : <View style={styles.line}>{about}</View>)}
      {origin?.text && <Quote text={origin.text} />}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', gap: 10, paddingBottom: 14 },
  head: { alignItems: 'center', gap: 6, paddingHorizontal: 24 },
  center: { textAlign: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, paddingHorizontal: 14 },
  quote: { flexDirection: 'row', alignItems: 'flex-start', alignSelf: 'stretch', gap: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.line },
  text: { flexShrink: 1 },
})
