import * as Clipboard from 'expo-clipboard'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import { memo, type ReactNode, type Ref, use, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Browser } from './Browser'
import { useChatBrowser } from '../../src/lib/useBrowser'
import { FlatList, type NativeScrollEvent, type ScrollViewProps, StyleSheet, View, type ViewProps } from 'react-native'
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { COMMON, USER } from '../../core/reactions.js'
import { fromServer, t } from '../../src/i18n'
import { statusOf } from '../../src/lib/activity'
import { isNotice, noticeIcon, noticeTask, noticeText } from '../../src/lib/background'
import { taskId } from '../../src/lib/chatTasks'
import { dayName, momentOf, openedDay } from '../../src/lib/sent'
import { useMinute } from '../../src/lib/useMinute'
import { agentOf, useAgent, useAgents } from '../../src/lib/agents'
import { fade, motion } from '../../src/design/tokens'
import { Feelings, useFeeling } from '../../src/lib/feelings'
import { captionOf } from '../../src/lib/pictures'
import { useStopReading } from '../../src/lib/speech'
import { ReadingState, useReadAloud } from './reading'
import { ThreadIcon } from './ThreadIcon'
import type { Goal } from '../../src/lib/pending'
import { useRecent } from '../../src/lib/useRecent'
import { useReplyView } from '../../src/lib/useReplyView'
import { passedFrom } from '../../src/lib/threads'
import type { Chat, ChoiceAnswer, Member, Message, TaskReference, Turn } from '../../src/types'
import { ask } from './ask'
import { Choice } from './Choice'
import { Companion } from './Companion'
import { Deeds } from './Deeds'
import { Trouble } from './Technical'
import { Drops } from './Drops'
import { EDITOR } from '../../core/flow'
import { Face } from './Face'
import { Files } from './Files'
import { Held } from './ui/Held'
import type { HeldAction } from './ui/held-types'
import { Button } from './ui/Button'
import { Icon } from './ui/Icon'
import { Press } from './ui/Press'
import { Label } from './ui/Label'
import { technicalShown } from './look'
import { Markdown, replyBlocks } from './Markdown'
import { Notice } from './Notice'
import { Pictures } from './Pictures'
import { Pills, reactionMenu } from './Reactions'
import { Receipt } from './Receipt'
import { arriving, easeOut, opening } from './replyMotion'
import { Scroller } from './Scroller'
import type { ScrollHandle } from './scroller-types'
import { colors, isIOS } from './theme'
import type { Rise } from './useRise'

/** After a break this long the bubbles no longer sit close together. */
const PAUSE = 3_600_000
/** A message this fresh still gets its entrance, in milliseconds. */
const JUST_NOW = 1000
const SEEK = 600
const KEEP_PLACE = { minIndexForVisible: 0 }

export type ThreadHandle = { toEnd(): void }

type Props = {
  chat: Chat
  showBrowser?: boolean
  turn?: Turn
  line?: string
  only?: ReadonlySet<string>
  goal?: Goal
  references?: TaskReference[]
  onTask?(id: string): void
  /** Movement of the field and keyboard; missing in the list preview. */
  rise?: Rise
  ref?: Ref<ThreadHandle>
  /** Whether the end of the chat has moved off the screen. */
  onAway?(away: boolean): void
  /** Missing in the list preview. */
  onRetry?(): void
  /** Loads a picture that waits for the user. Missing in the list preview. */
  onPicture?(message: Message, index: number): Promise<unknown>
  onChoose?(message: Message, answer: ChoiceAnswer, reply: string): Promise<unknown>
  /** Missing in the list preview and when the server cannot change what was sent. */
  changes?: {
    /** Asks a question again with a new text. */
    edit(message: Message, text: string): void
    /** A copy of the chat up to this reply. */
    branch(message: Message): void
    /** Whether an edited question goes on in a copy. */
    continuesInCopy(message: Message): boolean
  }
  /** Opens a clean side thread that takes only this passage along. */
  onThread?(message: Message): void
  /** Opens the thread an outcome came from. Missing when it no longer exists. */
  threadOf?(from: { thread?: string; kind?: string; detail?: string }): { chat: Chat; open(): void } | undefined
  /** What stands at the very top. */
  head?: ReactNode
  /** Puts the user's reaction on a message or takes it back. Missing in the list preview and when the server has no reactions. */
  react?(message: Message, emoji: string): void
}

export function Thread({ chat, showBrowser, turn, line, only, goal, references = [], onTask, rise, ref, onAway, onRetry, onPicture, onChoose, changes, onThread, threadOf, head, react }: Props) {
  const browser = useChatBrowser(turn?.actions)

  const reacting = useRef(react)
  useEffect(() => {
    reacting.current = react
  })
  const choosing = useRef(onChoose)
  useEffect(() => {
    choosing.current = onChoose
  })
  const choose = useCallback((message: Message, answer: ChoiceAnswer, reply: string) => choosing.current?.(message, answer, reply) ?? Promise.resolve(), [])
  const toggle = useCallback((message: Message, emoji: string) => reacting.current?.(message, emoji), [])
  // The rows get functions that never change, so they are not redrawn with every change in a reply.
  const latest = useRef(changes)
  useEffect(() => {
    latest.current = changes
  })
  const rewrite = useCallback((message: Message) => {
    ask({
      title: t('Edit the message'),
      note: latest.current?.continuesInCopy(message) ? t('Continues in a copy, and this chat stays as it is.') : t('The last reply will be replaced.'),
      multiline: true,
      action: t('Send'),
      value: message.text,
      onAnswer: (text) => {
        if (text !== message.text) latest.current?.edit(message, text)
      },
    })
  }, [])
  const branch = useCallback((message: Message) => latest.current?.branch(message), [])
  const asiding = useRef(onThread)
  useEffect(() => {
    asiding.current = onThread
  })
  const aside = useCallback((message: Message) => asiding.current?.(message), [])
  const scroller = useRef<ScrollHandle>(null)
  const list = useRef<FlatList<Message>>(null)
  const seeking = useRef<ReturnType<typeof setTimeout>>(undefined)
  const stopSeeking = () => {
    clearTimeout(seeking.current)
    seeking.current = undefined
  }
  const [found, setFound] = useState<string>()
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
  const remaining = ({ contentInset, contentOffset, contentSize, layoutMeasurement }: NativeScrollEvent) =>
    contentSize.height + (isIOS ? contentInset.bottom : inset.current) - contentOffset.y - layoutMeasurement.height
  const still = useReducedMotion()
  const top = use(HeaderHeightContext) ?? 0
  const { color, name } = useAgent(chat.agent)
  const technical = useSyncExternalStore(technicalShown.subscribe, technicalShown.read)
  const { rows: all, tail, fresh, delivery, deliveryOf, canRetry: retriable, beat, working } = useReplyView(chat, turn, still, technical, line)
  const rows = only ? all.filter(({ id }) => only.has(id)) : all
  const ends = !only || Boolean(tail && only.has(tail.id))
  const canRetry = ends && retriable
  const { start, showOlder } = useRecent(rows, fresh, goal?.id)
  const known = useRef<Set<string>>(undefined)
  /** When each message came during a reply. The list may draw it a moment later, and draws it anew after scrolling back. */
  const arrivals = useRef(new Map<string, number>())
  const going = useRef(false)
  // The last message comes together with the end of the reply.
  const live = Boolean(turn || beat || going.current)
  const added = live ? rows.filter(({ id, role }) => (known.current ? !known.current.has(id) : role === 'user' && id === tail?.id)) : []
  for (const { id } of added) if (!arrivals.current.has(id)) arrivals.current.set(id, Date.now())
  const arrived = added.find(({ role, deeds }) => role === 'assistant' && !deeds)?.id
  useLayoutEffect(() => {
    known.current = new Set(rows.map(({ id }) => id))
    going.current = Boolean(turn)
  })
  const adding = useRef(false)
  const loadOlder = () => {
    if (start === 0 || adding.current) return
    adding.current = true
    showOlder()
  }
  const agents = useAgents()
  const doing = turn && statusOf(turn, chat.agent ?? 'meldbot', (id) => agentOf(agents, id).name)
  const asked = rows.findLast(({ role }) => role === 'user')?.id
  // A longer chat appears only once it is at its end, without flashing its beginning.
  const [settled, setSettled] = useState(rows.length < 3)

  const holding = useRef(false)
  const marked = useRef<string>(undefined)
  const lineAt = useRef<number>(undefined)
  const size = useRef({ content: 0, view: 0 })
  const cover = useRef(0)
  useLayoutEffect(() => {
    cover.current = isIOS ? top : 0
  }, [top])
  useLayoutEffect(() => {
    marked.current = fresh
    lineAt.current = undefined
    holding.current = Boolean(fresh) && pinned.current
  }, [fresh])
  // A reply is read from its start, so one longer than the screen stops there.
  useLayoutEffect(() => {
    if (!arrived || !pinned.current) return
    marked.current = arrived
    lineAt.current = undefined
    holding.current = true
  }, [arrived])

  const floor = rise?.floor
  const follow = useCallback((animated = false) => {
    if (holding.current && lineAt.current !== undefined) {
      const end = size.current.content + (isIOS ? floor?.value ?? 0 : inset.current) - size.current.view
      const start = Math.max(lineAt.current - cover.current, 0)
      if (start < end) {
        pin(false)
        scroller.current?.scrollTo({ y: start, animated: false })
        onAway?.(end - start > 160)
        return
      }
    }
    if (pinned.current) scroller.current?.scrollToEnd({ animated })
  }, [floor, onAway])
  useImperativeHandle(ref, () => ({
    toEnd() {
      stopSeeking()
      holding.current = false
      pin(true)
      follow()
      onAway?.(false)
    },
  }), [follow, onAway])
  useEffect(() => {
    const timer = setTimeout(() => {
      follow()
      if (!marked.current || lineAt.current !== undefined) setSettled(true)
    }, 60)
    const limit = setTimeout(() => setSettled(true), 400)
    return () => {
      clearTimeout(timer)
      clearTimeout(limit)
    }
  }, [follow])
  const Cell = useCallback(({ item, style, children, onFocusCapture, onLayout }: ViewProps & { item: Message }) => (
    <View
      style={style}
      onFocusCapture={onFocusCapture}
      onLayout={(event) => {
        onLayout?.(event)
        if (item.id !== marked.current) return
        lineAt.current = event.nativeEvent.layout.y
        follow()
        setSettled(true)
      }}
    >
      {children}
    </View>
  ), [follow])
  const first = useRef(asked)
  useEffect(() => {
    if (first.current === asked) return
    first.current = asked
    stopSeeking()
    holding.current = false
    pin(true)
    follow(!still)
  }, [asked, follow, still])

  const place = goal ? rows.findIndex(({ id }) => id === goal.id) - start : -1
  const seek = useRef<(animated: boolean) => void>(undefined)
  useEffect(() => {
    seek.current = (animated) => {
      if (place >= 0) list.current?.scrollToIndex({ index: place, viewPosition: 0.5, animated })
    }
  })
  const seekIn = (delay: number) => {
    stopSeeking()
    seeking.current = setTimeout(() => {
      seeking.current = undefined
      seek.current?.(false)
    }, delay)
  }
  useEffect(() => {
    if (!goal || place < 0) return
    holding.current = false
    pin(false)
    setFound(goal.id)
    seekIn(SEEK)
    seek.current?.(!still)
    const timer = setTimeout(() => setFound(undefined), 2400)
    return () => {
      clearTimeout(timer)
      stopSeeking()
      setFound(undefined)
    }
  }, [goal])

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

  const dayAt = (index: number) => openedDay(rows, index)
  const paused = (index: number) => (rows[index].at ?? 0) - (rows[index - 1].at ?? 0) > PAUSE
  const joined = (index: number) => index > 0 && rows[index]?.role === rows[index - 1].role && rows[index].id !== fresh && !dayAt(index) && !paused(index)
  const bubbled = (index: number) => Boolean(rows[index] && !rows[index].deeds && !isNotice(rows[index]))
  const retry = canRetry ? onRetry : undefined
  const failed = tail && (tail.error || tail.role === 'user')
  const draw = (item: Message, index: number) => {
    if (isNotice(item)) {
      const task = onTask && !only && noticeTask(item, references)
      const thread = threadOf?.(item)
      return <Notice icon={noticeIcon(item)} lead={thread && <ThreadIcon look={thread.chat} size={20} />} text={noticeText(item)} style={styles.news} onPress={thread?.open ?? (task ? () => onTask(taskId(task.number)) : undefined)} />
    }
    if (item.deeds) {
      return (
        <View style={joined(index) ? styles.near : styles.far}>
          <Deeds deeds={item.deeds} chat={chat.id} talker={chat.agent ?? 'meldbot'} technical={technical} references={references} onTask={only ? undefined : onTask} threadOf={threadOf} />
        </View>
      )
    }
    const mine = item.role === 'user'
    const delivered = mine ? deliveryOf(item) : undefined
    // Until a message arrives and its reply ends, the server has nothing to change.
    const fixed = changes && item.text && delivered !== 'pending' && delivered !== 'failed' && !turn?.tail.some(({ id }) => id === item.id)
    const finished = delivered !== 'pending' && delivered !== 'failed' && !turn?.tail.some(({ id }) => id === item.id)
    return (
      <Bubble
        message={item}
        from={mine && item.thread ? threadOf?.(item) : undefined}
        found={item.id === found}
        onReact={react && finished && !item.choice && (item.text || item.files) ? toggle : undefined}
        pending={delivered === 'pending'}
        animate={!still && Date.now() - (arrivals.current.get(item.id) ?? 0) < JUST_NOW}
        // Messages from the same person sit close together and turn their smaller corners towards each other.
        above={joined(index)}
        below={joined(index + 1)}
        tightAbove={joined(index) && bubbled(index - 1)}
        tightBelow={joined(index + 1) && bubbled(index + 1)}
        doing={item.team && turn?.doing}
        onPicture={onPicture}
        onChoose={onChoose && choose}
        onRetry={item === tail ? retry : undefined}
        onEdit={fixed && mine ? rewrite : undefined}
        onBranch={fixed && !mine && !item.step ? branch : undefined}
        onThread={onThread && finished && !mine && item.text ? aside : undefined}
      />
    )
  }

  return (
    <Feelings value={turn?.feelings}>
      <FlatList
        ref={list}
        data={rows.slice(start)}
        maintainVisibleContentPosition={KEEP_PLACE}
        CellRendererComponent={Cell}
        keyExtractor={({ id }) => id}
        renderScrollComponent={renderScroll}
        style={[styles.list, !settled && styles.hidden]}
        contentContainerStyle={[styles.content, isIOS && { paddingTop: top + 8 }]}
        scrollIndicatorInsets={isIOS ? { top } : undefined}
        initialNumToRender={20}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScrollToIndexFailed={({ highestMeasuredFrameIndex: last }) => {
          if (last > 0) list.current?.scrollToIndex({ index: last, animated: false })
          seekIn(50)
        }}
        // Only a finger detaches it; a growing reply triggers scrolling too.
        onScrollBeginDrag={({ nativeEvent }) => {
          left.current = remaining(nativeEvent)
          stopSeeking()
          holding.current = false
          pin(false)
          rise?.touch(true)
        }}
        onScrollEndDrag={() => rise?.touch(false)}
        onMomentumScrollEnd={({ nativeEvent }) => {
          if (pinned.current && remaining(nativeEvent) > 1) follow()
        }}
        // Tapping the status bar scrolls to the top without dragging.
        onScrollToTop={() => {
          stopSeeking()
          holding.current = false
          pin(left.current < 24)
          onAway?.(left.current > 160)
          loadOlder()
        }}
        onScroll={({ nativeEvent }) => {
          const before = left.current
          left.current = remaining(nativeEvent)
          if (left.current < 24 && left.current < before && !seeking.current) pin(true)
          onAway?.(!pinned.current && left.current > 160)
          if (!pinned.current && !holding.current && !seeking.current && nativeEvent.contentOffset.y < nativeEvent.layoutMeasurement.height) loadOlder()
        }}
        onContentSizeChange={(_, height) => {
          size.current.content = height
          adding.current = false
          follow()
        }}
        onLayout={({ nativeEvent }) => {
          size.current.view = nativeEvent.layout.height
          follow()
        }}
        renderItem={({ item, index }) => {
          const day = dayAt(start + index)
          return (
            <>
              {item.id === fresh && <NewLine />}
              {day !== undefined && <Day at={day} bare={item.id === fresh} />}
              {draw(item, start + index)}
            </>
          )
        }}
        ListHeaderComponent={start > 0 ? (
          <View style={styles.older}>
            <Button
              kind="quiet"
              size="small"
              label={t('Show older messages')}
              onPress={() => {
                holding.current = false
                pin(false)
                loadOlder()
              }}
            />
          </View>
        ) : only ? undefined : <>{head}</>}
        ListFooterComponent={
          <>
            {showBrowser && browser && <Browser key={browser.inline.agent} chat={chat.id} open {...browser} />}
            <View style={styles.seat}>
              <View accessible={Boolean(turn)} accessibilityLiveRegion="polite" accessibilityLabel={turn ? turn.accepted ? t('{name} is replying', { name }) : t('Sending') : undefined}>
                {(working || chat.agent !== EDITOR) && <Companion agent={chat.agent} working={working} />}
              </View>
              {working && doing && (
                <Animated.View key={doing} entering={still ? undefined : FadeIn.duration(180)} style={styles.doing}>
                  <Label kind="subheadline" muted numberOfLines={1}>{doing}</Label>
                </Animated.View>
              )}
              {failed && retry && (
                <Button kind="raised" size="small" icon="retry" label={t('Retry')} about={t('Retry the reply')} hitSlop={6} onPress={retry} />
              )}
              {ends && delivery && tail && !isNotice(tail) && <Receipt key={tail.id} status={delivery} color={color} />}
            </View>
          </>
        }
      />
    </Feelings>
  )
}

const Day = ({ at, bare }: { at: number; bare: boolean }) => (
  <View style={[styles.day, bare && styles.dayBare]}>
    {!bare && <View style={styles.dayRule} />}
    <Label kind="caption1" muted style={styles.dayText}>{dayName(at, useMinute())}</Label>
    {!bare && <View style={styles.dayRule} />}
  </View>
)

const NewLine = () => (
  <View style={styles.newLine} accessible accessibilityLabel={t('New messages')}>
    <View style={styles.newRule} />
    <View style={styles.newMark}><Label kind="caption1" style={styles.newText}>{t('New')}</Label></View>
    <View style={styles.newRule} />
  </View>
)

/** Bubble corners: the regular ones and those next to another message from the same person. */
const ROUND = 20
const TIGHT = 8

const Reply = memo(function Reply({ text, top, bottom }: { text: string; top: number; bottom: number }) {
  const parts = replyBlocks(text)
  return parts.map(({ kind, content }, index) => (
    <View key={index} style={[styles.bot, kind === 'prose' ? styles.bubble : styles.card, {
      borderTopLeftRadius: index === 0 ? top : TIGHT,
      borderBottomLeftRadius: index === parts.length - 1 ? bottom : TIGHT,
    }]}>
      {content}
    </View>
  ))
})

type BubbleProps = { message: Message; from?: { chat: Chat; open(): void }; found: boolean; pending: boolean; /** Only for a message with a team. */ doing?: Turn['doing']; animate: boolean; above: boolean; below: boolean; tightAbove: boolean; tightBelow: boolean; onPicture: Props['onPicture']; onChoose: Props['onChoose']; onRetry?(): void; onEdit?(message: Message): void; onBranch?(message: Message): void; onThread?(message: Message): void; onReact?(message: Message, emoji: string): void }

const Bubble = memo(function Bubble({ message, found, pending, doing, animate, above, below, tightAbove, tightBelow, onPicture, onChoose, onRetry, onEdit, onBranch, onThread, onReact, from }: BubbleProps) {
  const { role, text, files, team, error } = message
  const mine = role === 'user'
  const { name: asker } = useAgent(message.by)
  // A row that was already in the history on opening needs no clock and no measuring.
  const [enter] = useState(animate)
  const [had] = useState(message.reactions)
  const aloud = useReadAloud(message.id, message.text || (files ? captionOf(files, message.text) : ''))
  const actions: HeldAction[] = []
  const heading = message.at ? momentOf(message.at) : undefined
  const caption = !mine && files ? captionOf(files, text) : ''
  const copyText = text || caption
  // A message of files alone has no bubble to hold.
  if (onReact && (copyText || !files || !mine)) actions.push(reactionMenu(COMMON, message.reactions?.[USER], (emoji) => onReact(message, emoji)))
  if (copyText) actions.push({ title: t('Copy'), icon: 'copy', onPress: () => void Clipboard.setStringAsync(copyText) })
  if (copyText && !mine) actions.push(aloud)
  if (onEdit) actions.push({ title: t('Edit the message'), icon: 'edit', onPress: () => onEdit(message) })
  if (onBranch) actions.push({ title: t('Continue in a copy from here'), icon: 'branch', onPress: () => onBranch(message) })
  if (onThread) actions.push({ title: t('Open a thread about this'), icon: 'fromMain', onPress: () => onThread(message) })
  if (onRetry) actions.push({ title: t('Retry'), icon: 'retry', onPress: onRetry })
  const [top, bottom] = [tightAbove ? TIGHT : ROUND, tightBelow ? TIGHT : ROUND]
  const corners = mine
    ? { borderTopRightRadius: top, borderBottomRightRadius: bottom }
    : { borderTopLeftRadius: top, borderBottomLeftRadius: bottom }
  const flat = !mine && !text && !team && Boolean(error)
  const look = mine ? [styles.bubble, styles.mine, corners, !enter && !pending && styles.delivered] : flat ? styles.flat : styles.reply
  const failure = error ? <Trouble problem={error} /> : null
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
      {message.thread ? (
        <Press style={styles.asker} label={passedFrom(from?.chat)} disabled={!from} hitSlop={10} onPress={from?.open}>
          <Icon name="fromMain" size={13} color={colors.muted} />
          <Label kind="footnote" muted style={styles.askerName}>{passedFrom(from?.chat)}</Label>
        </Press>
      ) : message.by && (
        <View style={styles.asker}>
          <Label kind="footnote" muted style={styles.askerName}>{t('asked by {name}', { name: asker })}</Label>
          <Face agent={message.by} size={18} variant="flat" />
        </View>
      )}
      <Label>{text}</Label>
    </>
  ) : (
    <>
      {team && (
        <View style={[styles.bubble, styles.bot, corners, !!text && { borderBottomLeftRadius: TIGHT }]}>
          <Crew team={team} doing={doing} />
        </View>
      )}
      {text ? <Reply text={text} top={team ? TIGHT : top} bottom={bottom} /> : null}
      {flat ? failure : null}
    </>
  )
  const row = message.choice ? (
    <View style={above ? styles.near : styles.far}>
      <Choice choice={message.choice} found={found} onChoose={onChoose && ((answer, reply) => onChoose(message, answer, reply))} />
    </View>
  ) : (
    <View style={[mine ? styles.right : styles.left, above ? styles.near : styles.far]}>
      {files && !mine && <Pictures files={files} caption={caption} actions={actions} heading={heading} onLoad={onPicture && ((index) => onPicture(message, index))} />}
      {files && !mine && caption ? (
        actions.length > 0 ? (
          <Held actions={actions} heading={heading} style={[styles.reply, styles.pictureCaption]}>
            <Reply text={caption} top={top} bottom={bottom} />
          </Held>
        ) : (
          <View style={[styles.reply, styles.pictureCaption]}>
            <Reply text={caption} top={top} bottom={bottom} />
          </View>
        )
      ) : null}
      {files && mine && <View style={styles.files}><Files files={files} size={files.length > 1 ? 120 : 200} /></View>}
      {/* A team card alone has nothing to copy, so its rows only react to taps. */}
      {files && !mine ? null : actions.length > 0 ? <Held actions={actions} heading={heading} style={look} accessible={!team}>{body}</Held> : text || !files ? <View style={look}>{body}</View> : null}
      {message.reactions && <Pills reactions={message.reactions} had={had} onRemove={onReact && ((emoji) => onReact(message, emoji))} />}
      {!mine && <ReadingState id={message.id} />}
      {!mine && !flat && !files && failure}
    </View>
  )
  return enter ? <Reveal mine={mine}>{row}</Reveal> : row
})

/**
 * The content is measured without clipping, and only its window grows. A message from an agent also fades in, rising a little.
 * The content lies outside the window's layout, because the phone would not measure it at all in a window of height 0.
 */
function Reveal({ mine, children }: { mine: boolean; children: ReactNode }) {
  const measured = useRef(0)
  const height = useSharedValue(0)
  const scale = useSharedValue(mine ? 0.9 : 1)
  const shown = useSharedValue(mine ? 1 : 0)
  const window = useAnimatedStyle(() => ({
    height: height.value,
    transform: [{ scale: scale.value }],
  }))
  const content = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * motion.arrive.rise }],
  }))

  const resize = (next: number) => {
    if (measured.current === next) return
    if (!measured.current) {
      height.value = withTiming(next, mine ? opening : arriving)
      scale.value = withTiming(1, opening)
      shown.value = withTiming(1, arriving)
    } else {
      height.value = mine ? next : withTiming(next, { duration: motion.grow.duration, easing: easeOut })
    }
    measured.current = next
  }

  return (
    <Animated.View style={[styles.clip, mine ? styles.fromRight : styles.fromLeft, window]}>
      <Animated.View style={[styles.inner, content]} onLayout={({ nativeEvent }) => resize(nativeEvent.layout.height)}>
        {children}
      </Animated.View>
    </Animated.View>
  )
}

const states = { working: 'working', done: 'done', failed: 'failed' } as const

const Working = ({ agent, color }: { agent: string; color: string }) => <Drops color={color} feeling={useFeeling(agent)} width={34} />

/** Who does what for the lead; each person's result can be expanded. */
function Crew({ team, doing }: { team: Member[]; doing?: Turn['doing'] }) {
  const agents = useAgents()
  // By position: the same agent can be asked more than once.
  const [open, setOpen] = useState<number | null>(null)
  return (
    <View>
      {team.map(({ agent, from, state, notes = [], task, text }, index) => {
        const { name, color } = agentOf(agents, agent)
        const expanded = open === index
        return (
          <View key={index}>
            <Press
              style={styles.member}
              expanded={expanded}
              onPress={() => setOpen(expanded ? null : index)}
            >
              <View style={styles.memberFace}>
                {state === 'working' ? <Working agent={agent} color={color} /> : <Face agent={agent} size={26} variant="flat" />}
              </View>
              <Label kind="headline">{name}</Label>
              <Label kind="subheadline" muted numberOfLines={1} style={[styles.status, state === 'failed' && styles.error]}>
                {(state === 'working' && (doing?.[agent] ?? notes.at(-1))) || (from && state !== 'failed' ? t('asked by {name}', { name: agentOf(agents, from).name }) : t(states[state]))}
              </Label>
              <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
            </Press>
            {expanded && (
              <View style={styles.work}>
                {[task, ...notes].map((line, index) => <Label key={index} kind="subheadline" muted>{line}</Label>)}
                {text ? state === 'failed' ? <Trouble problem={text} /> : <Markdown text={text} /> : null}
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
  older: { alignItems: 'center' },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  left: { alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  clip: { overflow: 'hidden' },
  inner: { position: 'absolute', top: 0, left: 0, right: 0 },
  fromLeft: { transformOrigin: 'left top' },
  fromRight: { transformOrigin: 'right top' },
  near: { paddingTop: 4 },
  far: { paddingTop: 14 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, marginBottom: 2 },
  dayBare: { justifyContent: 'center', marginTop: 8 },
  dayRule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.edge },
  dayText: { flexShrink: 1, textAlign: 'center', fontWeight: '500' },
  newLine: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 20 },
  newRule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: fade(colors.accent, 0.6) },
  newMark: { paddingHorizontal: 9, paddingVertical: 2, borderRadius: 10, backgroundColor: colors.accent },
  newText: { color: colors.onAccent, fontWeight: '600' },
  files: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, marginBottom: 6 },
  pictureCaption: { marginTop: 6 },
  bubble: { gap: 10, paddingHorizontal: 15, paddingVertical: 11, borderRadius: ROUND, borderCurve: 'continuous' },
  mine: { maxWidth: '82%' },
  sending: { backgroundColor: colors.raised, borderColor: colors.edge },
  delivered: { backgroundColor: colors.mine, borderColor: colors.mine },
  paper: { ...StyleSheet.absoluteFill, borderRadius: ROUND, borderCurve: 'continuous', borderWidth: 1 },
  reply: { maxWidth: '88%', alignItems: 'flex-start', gap: 4 },
  card: { borderRadius: ROUND, borderCurve: 'continuous', overflow: 'hidden' },
  bot: { maxWidth: '100%', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.raised },
  error: { color: colors.error },
  flat: { maxWidth: '88%' },
  news: { alignSelf: 'center', marginTop: 24, marginBottom: 4 },
  doing: { flex: 1, paddingLeft: 5, paddingRight: 14 },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 48, marginTop: 3 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, minWidth: '100%' },
  asker: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  askerName: { flexShrink: 1 },
  memberFace: { width: 32, alignItems: 'center' },
  status: { flex: 1 },
  work: { gap: 8, marginLeft: 15, paddingLeft: 14, paddingBottom: 10, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.muted },
})
