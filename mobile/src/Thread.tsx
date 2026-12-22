import { Feather } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'
import { memo, useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { agentOf, useAgent, useAgents } from '../../src/lib/agents'
import type { Chat, Member, Message, Turn } from '../../src/types'
import { Drops } from './Drops'
import { Face } from './Face'
import { Markdown } from './Markdown'
import { colors, fonts } from './theme'

type Props = { chat: Chat; turn?: Turn; onRetry(): void }

export function Thread({ chat, turn, onRetry }: Props) {
  const list = useRef<FlatList<Message>>(null)
  // Nowa treść przewija na dół, chyba że czytelnik cofnął się w historii.
  const pinned = useRef(true)
  const { color, name } = useAgent(chat.agent)
  const rows = turn ? [...chat.messages, ...turn.tail] : chat.messages
  const last = rows.at(-1)
  const asked = rows.findLast(({ role }) => role === 'user')?.id
  useEffect(() => {
    pinned.current = true
    list.current?.scrollToEnd({ animated: true })
  }, [asked])

  const follow = () => {
    if (pinned.current) list.current?.scrollToEnd({ animated: false })
  }
  const isPending = (message: Message) => {
    if (!turn || message.role !== 'user') return false
    if (message === chat.messages.at(-1)) return !turn.accepted
    return turn.tail.includes(message) && !message.delivery
  }

  return (
    <FlatList
      ref={list}
      data={rows}
      keyExtractor={({ id }) => id}
      style={styles.list}
      contentContainerStyle={styles.content}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={32}
      // Odpina tylko palec; rosnąca odpowiedź też wywołuje przewijanie.
      onScrollBeginDrag={() => {
        pinned.current = false
      }}
      onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
        if (contentSize.height - contentOffset.y - layoutMeasurement.height < 40) pinned.current = true
      }}
      onContentSizeChange={follow}
      onLayout={follow}
      renderItem={({ item, index }) => (
        <Bubble message={item} pending={isPending(item)} close={item.role === 'assistant' && Boolean(rows[index - 1]?.step)} />
      )}
      ListFooterComponent={
        <View style={styles.seat}>
          {turn ? (
            <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${name} odpowiada`}>
              <Drops color={color} />
            </View>
          ) : (
            <>
              <Face agent={chat.agent} size={52} live />
              {last?.role === 'assistant' && last.text ? <CopyButton text={last.text} /> : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Ponów odpowiedź" hitSlop={8} style={styles.action} onPress={onRetry}>
                <Feather name="rotate-cw" size={16} color={colors.muted} />
              </Pressable>
            </>
          )}
        </View>
      }
    />
  )
}

const receipts = { received: null, failed: 'Nie potwierdzono odbioru', cancelled: 'Wysyłanie zatrzymane' }

type BubbleProps = {
  message: Message
  pending: boolean
  /** Kolejne wiadomości z jednej pracy stoją bliżej siebie. */
  close: boolean
}

const Bubble = memo(function Bubble({ message, pending, close }: BubbleProps) {
  const { role, text, team, error, delivery } = message
  const copy = () => void Clipboard.setStringAsync(text)
  if (role === 'user') {
    const receipt = delivery && receipts[delivery]
    return (
      <View style={styles.mineRow}>
        <Pressable onLongPress={copy} accessibilityHint="Przytrzymaj, aby skopiować" style={[styles.mine, pending && styles.pending]}>
          <Text style={styles.text}>{text}</Text>
        </Pressable>
        {receipt && <Text style={styles.receipt}>{receipt}</Text>}
      </View>
    )
  }
  return (
    <Pressable onLongPress={copy} style={[styles.bot, close && styles.close]}>
      {team && <Crew team={team} />}
      {text ? <Markdown text={text} /> : null}
      {error ? <Text style={[styles.text, styles.error]} accessibilityRole="alert">{error}</Text> : null}
    </Pressable>
  )
})

const states = { working: 'pracuje', done: 'gotowe', failed: 'nie udało się' }

/** Kto i co robi dla szefa; wynik każdej osoby da się rozwinąć. */
function Crew({ team }: { team: Member[] }) {
  const agents = useAgents()
  const [open, setOpen] = useState<string | null>(null)
  return (
    <View style={styles.crew}>
      {team.map(({ agent, state, notes = [], task, text }) => {
        const { name, color } = agentOf(agents, agent)
        const expanded = open === agent
        return (
          <View key={agent}>
            <Pressable
              style={styles.member}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setOpen(expanded ? null : agent)}
            >
              <View style={styles.memberFace}>
                {state === 'working' ? <Drops color={color} size={6} /> : <Face agent={agent} size={32} />}
              </View>
              <Text style={[styles.text, styles.name]}>{name}</Text>
              <Text numberOfLines={1} style={[styles.note, styles.status, state === 'failed' && styles.error]}>
                {(state === 'working' && notes.at(-1)) || states[state]}
              </Text>
              <Feather name={expanded ? 'chevron-down' : 'chevron-right'} size={16} color={colors.muted} />
            </Pressable>
            {expanded && (
              <View style={styles.work}>
                {[task, ...notes].map((line, index) => <Text key={index} style={styles.note}>{line}</Text>)}
                {text ? <Markdown text={text} /> : null}
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? 'Skopiowano' : 'Kopiuj'}
      hitSlop={8}
      style={styles.action}
      onPress={() => void Clipboard.setStringAsync(text).then(() => setCopied(true))}
    >
      <Feather name={copied ? 'check' : 'copy'} size={16} color={colors.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { gap: 14, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16 },
  text: { color: colors.ink, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23 },
  mineRow: { alignItems: 'flex-end', gap: 4 },
  mine: { maxWidth: '85%', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: colors.mine, backgroundColor: colors.mine },
  pending: { borderColor: colors.edge, backgroundColor: colors.raised },
  receipt: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12 },
  bot: { alignSelf: 'flex-start', maxWidth: '94%', gap: 12, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.raised },
  close: { marginTop: -8 },
  error: { color: colors.error },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingLeft: 4 },
  action: { padding: 6 },
  crew: { gap: 2 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, minWidth: '100%' },
  memberFace: { width: 32, alignItems: 'center' },
  name: { fontFamily: fonts.bold },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  status: { flex: 1 },
  work: { gap: 8, marginLeft: 15, paddingLeft: 14, paddingBottom: 10, borderLeftWidth: 1, borderLeftColor: colors.edge },
})
