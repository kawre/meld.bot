import * as Clipboard from 'expo-clipboard'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import { memo, type ReactNode, type Ref, use, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { FlatList, type ScrollViewProps, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { fromServer, t } from '../../src/i18n'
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

/** After a break this long the chat gets a new timestamp. */
const PAUSE = 3_600_000

export type ThreadHandle = { toEnd(): void }

type Props = {
  chat: Chat
  turn?: Turn
  /** Movement of the field and keyboard; missing in the list preview. */
  rise?: Rise
  ref?: Ref<ThreadHandle>
  /** Whether the end of the chat has moved off the screen. */
  onAway?(away: boolean): void
  /** Missing in the list preview. */
  onRetry?(): void
}

export function Thread({ chat, turn, rise, ref, onAway, onRetry }: Props) {
  const scroller = useRef<ScrollHandle>(null)
  // New content scrolls to the bottom unless the reader has gone back in the history.
  const pinned = useRef(true)
  /** The same for movement outside React. */
  const held = useSharedValue(true)
  const pin = (on: boolean) => {
    if (pinned.current === on) return
    pinned.current = on
    held.value = on
  }
  const inset = useRef(0)
  /** How much content is still below the screen. */
  const left = useRef(0)
  const still = useReducedMotion()
  const top = use(HeaderHeightContext) ?? 0
  const { color, name } = useAgent(chat.agent)
  const { rows, tail, delivery, deliveryOf, canRetry, beat, working } = useReplyView(chat, turn, still)
  const asked = rows.findLast(({ role }) => role === 'user')?.id
  // A longer chat appears only once it is at its end, without flashing its beginning.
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
      // Only a finger detaches it; a growing reply triggers scrolling too.
      onScrollBeginDrag={() => {
        pin(false)
        rise?.touch(true)
      }}
      onScrollEndDrag={() => rise?.touch(false)}
      // Tapping the status bar scrolls to the top without dragging.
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
          // Messages from the same person sit close together and turn their smaller corners towards each other.
          above={joined(index)}
          below={joined(index + 1)}
          onRetry={item === tail ? retry : undefined}
        />
      )}
      ListFooterComponent={
        <View style={styles.seat}>
          <View accessible={Boolean(turn)} accessibilityLiveRegion="polite" accessibilityLabel={turn ? turn.accepted ? t('{name} is replying', { name }) : t('Sending') : undefined}>
            <Companion agent={chat.agent} working={working} />
          </View>
          {failed && retry && (
            <Button kind="raised" size="small" icon="retry" label={t('Retry')} about={t('Retry the reply')} hitSlop={6} onPress={retry} />
          )}
          {delivery && <Receipt key={tail?.id} status={delivery} color={color} />}
        </View>
      }
    />
  )
}

/** Bubble corners: the regular ones and those next to another message from the same person. */
const ROUND = 21
const TIGHT = 7

type BubbleProps = { message: Message; pending: boolean; animate: boolean; time?: number; above: boolean; below: boolean; onRetry?(): void }

const Bubble = memo(function Bubble({ message, pending, animate, time, above, below, onRetry }: BubbleProps) {
  const { role, text, files, team, error } = message
  const mine = role === 'user'
  // A row that was already in the history on opening needs no clock and no measuring.
  const [enter] = useState(animate)
  const actions: HeldAction[] = []
  if (text) actions.push({ title: t('Copy'), icon: 'copy', onPress: () => void Clipboard.setStringAsync(text) })
  if (onRetry) actions.push({ title: t('Retry'), icon: 'retry', onPress: onRetry })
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
      {error ? <Label style={styles.error} accessibilityRole="alert">{fromServer(error)}</Label> : null}
    </>
  )
  const row = (
    <View style={[mine ? styles.right : styles.left, above ? styles.near : styles.far]}>
      {files && <View style={styles.files}><Files files={files} size={files.length > 1 ? 120 : 200} /></View>}
      {/* A team card alone has nothing to copy, so its rows only react to taps. */}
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
 * The content is measured without clipping. As pieces arrive, only its window grows.
 * The content lies outside the window's layout, because the phone would not measure it at all in a window of height 0.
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

const states = { working: 'working', done: 'done', failed: 'failed' } as const

/** Who does what for the lead; each person's result can be expanded. */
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
                {(state === 'working' && notes.at(-1)) || t(states[state])}
              </Label>
              <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
            </Press>
            {expanded && (
              <View style={styles.work}>
                {[task, ...notes].map((line, index) => <Label key={index} kind="subheadline" muted>{line}</Label>)}
                {text ? <Markdown text={state === 'failed' ? fromServer(text) : text} /> : null}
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
