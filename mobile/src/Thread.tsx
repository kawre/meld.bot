import * as Clipboard from 'expo-clipboard'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import { memo, type ReactNode, type Ref, use, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { FlatList, type ScrollViewProps, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { agentOf, useAgent, useAgents } from '../../src/lib/agents'
import { motion } from '../../src/design/tokens'
import { useReplyView } from '../../src/lib/useReplyView'
import type { Chat, Member, Message, Turn } from '../../src/types'
import { Companion } from './Companion'
import { Drops } from './Drops'
import { Face } from './Face'
import { Files } from './Files'
import { Held } from './ui/Held'
import type { HeldAction } from './ui/held-types'
import { Button } from './ui/Button'
import { Icon } from './ui/Icon'
import { Press } from './ui/Press'
import { Label } from './ui/Label'
import { Markdown } from './Markdown'
import { Receipt } from './Receipt'
import { easeOut, opening } from './replyMotion'
import { Scroller } from './Scroller'
import type { ScrollHandle } from './scroller-types'
import { stamp } from './summary'
import { colors, isIOS } from './theme'
import type { Rise } from './useRise'

/** Po tak długiej przerwie rozmowa dostaje nową godzinę. */
const PAUSE = 3_600_000

export type ThreadHandle = { toEnd(): void }

type Props = {
  chat: Chat
  turn?: Turn
  /** Ruch pola i klawiatury; brak w podglądzie na liście. */
  rise?: Rise
  ref?: Ref<ThreadHandle>
  /** Czy koniec rozmowy uciekł poza ekran. */
  onAway?(away: boolean): void
  /** Brak w podglądzie na liście. */
  onRetry?(): void
}

export function Thread({ chat, turn, rise, ref, onAway, onRetry }: Props) {
  const scroller = useRef<ScrollHandle>(null)
  // Nowa treść przewija na dół, chyba że czytelnik cofnął się w historii.
  const pinned = useRef(true)
  /** To samo dla ruchu poza Reactem. */
  const held = useSharedValue(true)
  const pin = (on: boolean) => {
    if (pinned.current === on) return
    pinned.current = on
    held.value = on
  }
  const inset = useRef(0)
  /** Ile treści jest jeszcze poniżej ekranu. */
  const left = useRef(0)
  const still = useReducedMotion()
  const top = use(HeaderHeightContext) ?? 0
  const { color, name } = useAgent(chat.agent)
  const { rows, tail, delivery, deliveryOf, canRetry, beat, working } = useReplyView(chat, turn, still)
  const asked = rows.findLast(({ role }) => role === 'user')?.id
  // Dłuższa rozmowa pokazuje się dopiero, gdy stoi na końcu, bez mignięcia początkiem.
  const [settled, setSettled] = useState(rows.length < 3)

  const follow = useCallback((animated = false) => {
    if (pinned.current) scroller.current?.scrollToEnd({ animated })
  }, [])
  useImperativeHandle(ref, () => ({
    toEnd() {
      pin(true)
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
    pin(true)
    follow(!still)
  }, [asked, follow, still])

  const renderScroll = useCallback((props: ScrollViewProps) => (
    <Scroller
      {...props}
      scroller={scroller}
      rise={rise}
      pinned={held}
      onInset={(bottom) => {
        inset.current = bottom
        follow()
      }}
    />
  ), [rise?.floor, rise?.lift, held, follow])

  const startsAt = (index: number) => {
    const at = rows[index]?.at
    return at && at - (rows[index - 1]?.at ?? 0) > PAUSE ? at : undefined
  }
  const joined = (index: number) => index > 0 && rows[index]?.role === rows[index - 1].role && !startsAt(index)
  const retry = canRetry ? onRetry : undefined
  const failed = tail && (tail.error || tail.role === 'user')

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
        pin(false)
        rise?.touch(true)
      }}
      onScrollEndDrag={() => rise?.touch(false)}
      // Dotknięcie paska stanu przewija na początek bez przeciągania.
      onScrollToTop={() => {
        pin(left.current < 24)
        onAway?.(left.current > 160)
      }}
      onScroll={({ nativeEvent: { contentInset, contentOffset, contentSize, layoutMeasurement } }) => {
        left.current = contentSize.height + (isIOS ? contentInset.bottom : inset.current) - contentOffset.y - layoutMeasurement.height
        if (left.current < 24) pin(true)
        onAway?.(!pinned.current && left.current > 160)
      }}
      onContentSizeChange={() => follow()}
      onLayout={() => follow()}
      renderItem={({ item, index }) => (
        <Bubble
          message={item}
          pending={item.role === 'user' && deliveryOf(item) === 'pending'}
          animate={item === tail && Boolean(turn || beat) && !still}
          time={startsAt(index)}
          // Wiadomości tej samej osoby stoją blisko siebie i zwracają ku sobie mniejsze rogi.
          above={joined(index)}
          below={joined(index + 1)}
          onRetry={item === tail ? retry : undefined}
        />
      )}
      ListFooterComponent={
        <View style={styles.seat}>
          <View accessible={Boolean(turn)} accessibilityLiveRegion="polite" accessibilityLabel={turn ? turn.accepted ? `${name} odpowiada` : 'Wysyłanie' : undefined}>
            <Companion agent={chat.agent} working={working} />
          </View>
          {failed && retry && (
            <Button kind="raised" size="small" icon="retry" label="Ponów" about="Ponów odpowiedź" hitSlop={6} onPress={retry} />
          )}
          {delivery && <Receipt key={tail?.id} status={delivery} color={color} />}
        </View>
      }
    />
  )
}

/** Rogi dymka: zwykłe i te przy sąsiedniej wiadomości tej samej osoby. */
const ROUND = 21
const TIGHT = 7

type BubbleProps = { message: Message; pending: boolean; animate: boolean; time?: number; above: boolean; below: boolean; onRetry?(): void }

const Bubble = memo(function Bubble({ message, pending, animate, time, above, below, onRetry }: BubbleProps) {
  const { role, text, files, team, error } = message
  const mine = role === 'user'
  // Wiersz, który już był w historii przy otwarciu, nie potrzebuje zegara ani pomiarów.
  const [enter] = useState(animate)
  const actions: HeldAction[] = []
  if (text) actions.push({ title: 'Kopiuj', icon: 'copy', onPress: () => void Clipboard.setStringAsync(text) })
  if (onRetry) actions.push({ title: 'Ponów', icon: 'retry', onPress: onRetry })
  const [top, bottom] = [above ? TIGHT : ROUND, below ? TIGHT : ROUND]
  const corners = mine
    ? { borderTopRightRadius: top, borderBottomRightRadius: bottom }
    : { borderTopLeftRadius: top, borderBottomLeftRadius: bottom }
  const look = [styles.bubble, mine ? styles.mine : styles.bot, corners, mine && !enter && !pending && styles.delivered]
  const body = mine ? (
    <>
      {enter ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.paper, corners, pending ? styles.sending : styles.delivered, {
            transitionProperty: ['backgroundColor', 'borderColor'],
            transitionDuration: 240,
          }]}
        />
      ) : pending ? <View style={[styles.paper, corners, styles.sending]} /> : null}
      <Label>{text}</Label>
    </>
  ) : (
    <>
      {team && <Crew team={team} />}
      {text ? <Markdown text={text} /> : null}
      {error ? <Label style={styles.error} accessibilityRole="alert">{error}</Label> : null}
    </>
  )
  const row = (
    <View style={[mine ? styles.right : styles.left, above ? styles.near : styles.far]}>
      {files && <View style={styles.files}><Files files={files} size={files.length > 1 ? 120 : 200} /></View>}
      {/* Sama karta zespołu nie ma czego kopiować, więc jej wiersze reagują tylko na dotknięcie. */}
      {actions.length > 0 ? <Held actions={actions} style={look} accessible={!team}>{body}</Held> : text || !files ? <View style={look}>{body}</View> : null}
    </View>
  )
  return (
    <View>
      {time && <Label kind="footnote" muted style={styles.time}>{stamp(time)}</Label>}
      {enter ? <Reveal mine={mine}>{row}</Reveal> : row}
    </View>
  )
})

/**
 * Mierzymy treść bez przycinania. Przy kolejnych fragmentach rośnie tylko jej okno.
 * Treść leży poza układem okna, bo telefon w oknie o wysokości 0 w ogóle by jej nie zmierzył.
 */
function Reveal({ mine, children }: { mine: boolean; children: ReactNode }) {
  const measured = useRef(0)
  const height = useSharedValue(0)
  const scale = useSharedValue(0.9)
  const window = useAnimatedStyle(() => ({
    height: height.value,
    transform: [{ scale: scale.value }],
  }))

  const resize = (next: number) => {
    if (measured.current === next) return
    if (!measured.current) {
      height.value = withTiming(next, opening)
      scale.value = withTiming(1, opening)
    } else {
      height.value = mine ? next : withTiming(next, { duration: motion.grow.duration, easing: easeOut })
    }
    measured.current = next
  }

  return (
    <Animated.View style={[styles.clip, mine ? styles.fromRight : styles.fromLeft, window]}>
      <View style={styles.inner} onLayout={({ nativeEvent }) => resize(nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  )
}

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
            <Press
              style={styles.member}
              expanded={expanded}
              onPress={() => setOpen(expanded ? null : agent)}
            >
              <View style={styles.memberFace}>
                {state === 'working' ? <Drops color={color} width={34} /> : <Face agent={agent} size={26} variant="flat" />}
              </View>
              <Label kind="headline">{name}</Label>
              <Label kind="subheadline" muted numberOfLines={1} style={[styles.status, state === 'failed' && styles.error]}>
                {(state === 'working' && notes.at(-1)) || states[state]}
              </Label>
              <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
            </Press>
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
  clip: { overflow: 'hidden' },
  inner: { position: 'absolute', top: 0, left: 0, right: 0 },
  fromLeft: { transformOrigin: 'left top' },
  fromRight: { transformOrigin: 'right top' },
  near: { paddingTop: 6 },
  far: { paddingTop: 14 },
  time: { marginTop: 24, marginBottom: 4, textAlign: 'center' },
  files: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, marginBottom: 6 },
  bubble: { gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderRadius: ROUND, borderCurve: 'continuous' },
  mine: { maxWidth: '80%' },
  sending: { backgroundColor: colors.raised, borderColor: colors.edge },
  delivered: { backgroundColor: colors.mine, borderColor: colors.mine },
  paper: { ...StyleSheet.absoluteFill, borderRadius: ROUND, borderCurve: 'continuous', borderWidth: 1 },
  bot: { maxWidth: '84%', backgroundColor: colors.raised },
  error: { color: colors.error },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 48, marginTop: 3 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, minWidth: '100%' },
  memberFace: { width: 32, alignItems: 'center' },
  status: { flex: 1 },
  work: { gap: 8, marginLeft: 15, paddingLeft: 14, paddingBottom: 10, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.muted },
})
