import * as Clipboard from 'expo-clipboard'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import { memo, type Ref, use, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { FlatList, Pressable, type ScrollViewProps, StyleSheet, View } from 'react-native'
import { KeyboardChatScrollView, type KeyboardChatScrollViewRef } from 'react-native-keyboard-controller'
import { type SharedValue, useReducedMotion } from 'react-native-reanimated'
import { agentOf, useAgent, useAgents } from '../../src/lib/agents'
import type { Chat, Member, Message, Turn } from '../../src/types'
import { Drops } from './Drops'
import { Face } from './Face'
import { Files } from './Files'
import { Held } from './Held'
import type { HeldAction } from './held-types'
import { Icon } from './Icon'
import { Label } from './Label'
import { Markdown } from './Markdown'
import { stamp } from './summary'
import { colors, isIOS } from './theme'

/** Po tak długiej przerwie rozmowa dostaje nową godzinę. */
const PAUSE = 3_600_000

export type ThreadHandle = { toEnd(): void }

type Props = {
  chat: Chat
  turn?: Turn
  /** Ile dołu ekranu zasłania pole wiadomości. */
  covered?: SharedValue<number>
  /** O ile mniej niż klawiatura podnosi się pole. */
  lift?: number
  ref?: Ref<ThreadHandle>
  /** Czy koniec rozmowy uciekł poza ekran. */
  onAway?(away: boolean): void
  /** Brak w podglądzie na liście. */
  onRetry?(): void
}

export function Thread({ chat, turn, covered, lift = 0, ref, onAway, onRetry }: Props) {
  const scroller = useRef<KeyboardChatScrollViewRef>(null)
  // Nowa treść przewija na dół, chyba że czytelnik cofnął się w historii.
  const pinned = useRef(true)
  const inset = useRef(0)
  /** Ile treści jest jeszcze poniżej ekranu. */
  const left = useRef(0)
  const still = useReducedMotion()
  const top = use(HeaderHeightContext) ?? 0
  const { color, name } = useAgent(chat.agent)
  const rows = turn ? [...chat.messages, ...turn.tail] : chat.messages
  const last = rows.at(-1)
  const asked = rows.findLast(({ role }) => role === 'user')?.id
  // Dłuższa rozmowa pokazuje się dopiero, gdy stoi na końcu, bez mignięcia początkiem.
  const [settled, setSettled] = useState(rows.length < 3)

  const follow = useCallback((animated = false) => {
    if (pinned.current) scroller.current?.scrollToEnd({ animated })
  }, [])
  useImperativeHandle(ref, () => ({
    toEnd() {
      pinned.current = true
      follow(!still)
      onAway?.(false)
    },
  }), [follow, still, onAway])
  useEffect(() => {
    const timer = setTimeout(() => {
      follow()
      setSettled(true)
    }, 60)
    return () => clearTimeout(timer)
  }, [follow])
  const first = useRef(asked)
  useEffect(() => {
    if (first.current === asked) return
    first.current = asked
    pinned.current = true
    follow(!still)
  }, [asked, follow, still])

  const renderScroll = useCallback((props: ScrollViewProps) => (
    <Scroller
      {...props}
      scroller={scroller}
      covered={covered}
      lift={lift}
      onInset={(bottom) => {
        inset.current = bottom
        follow()
      }}
    />
  ), [covered, lift, follow])

  const isPending = (message: Message) => {
    if (!turn || message.role !== 'user') return false
    if (message === chat.messages.at(-1)) return !turn.accepted
    return turn.tail.includes(message) && !message.delivery
  }
  const startsAt = (index: number) => {
    const at = rows[index]?.at
    return at && at - (rows[index - 1]?.at ?? 0) > PAUSE ? at : undefined
  }
  const joined = (index: number) => index > 0 && rows[index]?.role === rows[index - 1].role && !startsAt(index)
  const failed = Boolean(last && (last.error || last.role === 'user'))

  return (
    <FlatList
      data={rows}
      keyExtractor={({ id }) => id}
      renderScrollComponent={renderScroll}
      style={[styles.list, !settled && styles.hidden]}
      contentContainerStyle={[styles.content, isIOS && { paddingTop: top + 8 }]}
      scrollIndicatorInsets={isIOS ? { top } : undefined}
      initialNumToRender={20}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={32}
      // Odpina tylko palec; rosnąca odpowiedź też wywołuje przewijanie.
      onScrollBeginDrag={() => {
        pinned.current = false
      }}
      // Dotknięcie paska stanu przewija na początek bez przeciągania.
      onScrollToTop={() => {
        pinned.current = left.current < 24
        onAway?.(left.current > 160)
      }}
      onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
        left.current = contentSize.height + inset.current - contentOffset.y - layoutMeasurement.height
        if (left.current < 24) pinned.current = true
        onAway?.(!pinned.current && left.current > 160)
      }}
      onContentSizeChange={() => follow()}
      onLayout={() => follow()}
      renderItem={({ item, index }) => (
        <Bubble
          message={item}
          pending={isPending(item)}
          time={startsAt(index)}
          // Wiadomości tej samej osoby stoją blisko siebie i zwracają ku sobie mniejsze rogi.
          above={joined(index)}
          below={joined(index + 1)}
          onRetry={!turn && index === rows.length - 1 ? onRetry : undefined}
        />
      )}
      ListFooterComponent={
        <View style={styles.seat}>
          {turn ? (
            <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${name} odpowiada`} style={styles.drops}>
              <Drops color={color} />
            </View>
          ) : (
            <>
              <Face agent={chat.agent} size={48} />
              {failed && onRetry ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Ponów odpowiedź"
                  hitSlop={6}
                  style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
                  onPress={onRetry}
                >
                  <Icon name="retry" size={14} />
                  <Label kind="subheadline" style={styles.strong}>Ponów</Label>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      }
    />
  )
}

type ScrollerProps = ScrollViewProps & {
  ref?: Ref<KeyboardChatScrollViewRef>
  scroller: { current: KeyboardChatScrollViewRef | null }
  covered?: SharedValue<number>
  lift: number
  onInset(bottom: number): void
}

/** Lista nie zmienia rozmiaru: klawiatura i rosnące pole tylko dokładają jej miejsca na dole. */
function Scroller({ ref, scroller, covered, lift, onInset, ...props }: ScrollerProps) {
  const attach = useCallback((node: KeyboardChatScrollViewRef | null) => {
    // FlatList podaje własny ref, a przewijanie na koniec z odstępem umie tylko sam widok.
    scroller.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [ref, scroller])
  return (
    <KeyboardChatScrollView
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      {...props}
      ref={attach}
      offset={lift}
      extraContentPadding={covered}
      onContentInsetChange={({ bottom }) => onInset(bottom)}
    />
  )
}

/** Rogi dymka: zwykłe i te przy sąsiedniej wiadomości tej samej osoby. */
const ROUND = 21
const TIGHT = 7

const receipts = { received: null, failed: 'Nie potwierdzono odbioru', cancelled: 'Wysyłanie zatrzymane' }

type BubbleProps = { message: Message; pending: boolean; time?: number; above: boolean; below: boolean; onRetry?(): void }

const Bubble = memo(function Bubble({ message, pending, time, above, below, onRetry }: BubbleProps) {
  const { role, text, files, team, error, delivery } = message
  const mine = role === 'user'
  const receipt = mine && delivery ? receipts[delivery] : null
  const actions: HeldAction[] = []
  if (text) actions.push({ title: 'Kopiuj', symbol: 'doc.on.doc', onPress: () => void Clipboard.setStringAsync(text) })
  if (onRetry) actions.push({ title: 'Ponów', symbol: 'arrow.clockwise', onPress: onRetry })
  const [top, bottom] = [above ? TIGHT : ROUND, below ? TIGHT : ROUND]
  const corners = mine
    ? { borderTopRightRadius: top, borderBottomRightRadius: bottom }
    : { borderTopLeftRadius: top, borderBottomLeftRadius: bottom }
  const look = [styles.bubble, mine ? styles.mine : styles.bot, corners, pending && styles.pending]
  const body = mine ? <Label>{text}</Label> : (
    <>
      {team && <Crew team={team} />}
      {text ? <Markdown text={text} /> : null}
      {error ? <Label style={styles.error} accessibilityRole="alert">{error}</Label> : null}
    </>
  )
  return (
    <View>
      {time && <Label kind="footnote" muted style={styles.time}>{stamp(time)}</Label>}
      <View style={[mine ? styles.right : styles.left, above ? styles.near : styles.far]}>
        {files && <View style={[styles.files, pending && styles.pending]}><Files files={files} size={files.length > 1 ? 120 : 200} /></View>}
        {/* Sama karta zespołu nie ma czego kopiować, więc jej wiersze reagują tylko na dotknięcie. */}
        {actions.length > 0 ? <Held actions={actions} style={look} accessible={!team}>{body}</Held> : text || !files ? <View style={look}>{body}</View> : null}
        {receipt && <Label kind="caption1" muted style={styles.receipt}>{receipt}</Label>}
      </View>
    </View>
  )
})

const states = { working: 'pracuje', done: 'gotowe', failed: 'nie udało się' }

/** Kto i co robi dla szefa; wynik każdej osoby da się rozwinąć. */
function Crew({ team }: { team: Member[] }) {
  const agents = useAgents()
  const [open, setOpen] = useState<string | null>(null)
  return (
    <View>
      {team.map(({ agent, state, notes = [], task, text }) => {
        const { name, color } = agentOf(agents, agent)
        const expanded = open === agent
        return (
          <View key={agent}>
            <Pressable
              style={({ pressed }) => [styles.member, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setOpen(expanded ? null : agent)}
            >
              <View style={styles.memberFace}>
                {state === 'working' ? <Drops color={color} size={6} /> : <Face agent={agent} size={32} />}
              </View>
              <Label kind="headline">{name}</Label>
              <Label kind="subheadline" muted numberOfLines={1} style={[styles.status, state === 'failed' && styles.error]}>
                {(state === 'working' && notes.at(-1)) || states[state]}
              </Label>
              <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
            </Pressable>
            {expanded && (
              <View style={styles.work}>
                {[task, ...notes].map((line, index) => <Label key={index} kind="subheadline" muted>{line}</Label>)}
                {text ? <Markdown text={text} /> : null}
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  hidden: { opacity: 0 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  left: { alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  near: { marginTop: 6 },
  far: { marginTop: 14 },
  time: { marginTop: 24, marginBottom: 4, textAlign: 'center' },
  files: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, marginBottom: 6 },
  bubble: { gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderRadius: ROUND, borderCurve: 'continuous' },
  mine: { maxWidth: '80%', backgroundColor: colors.mine },
  bot: { maxWidth: '84%', backgroundColor: colors.raised },
  pending: { opacity: 0.55 },
  receipt: { marginTop: 3, marginRight: 6 },
  error: { color: colors.error },
  strong: { fontWeight: '600' },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, marginTop: 8 },
  drops: { paddingLeft: 12 },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.raised },
  pressed: { opacity: 0.6 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, minWidth: '100%' },
  memberFace: { width: 32, alignItems: 'center' },
  status: { flex: 1 },
  work: { gap: 8, marginLeft: 15, paddingLeft: 14, paddingBottom: 10, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.muted },
})
