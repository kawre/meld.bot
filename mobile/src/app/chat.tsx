import asideIcon from '@expo/material-symbols/dock_to_left.xml'
import { router, Stack, useFocusEffect, useIsPreview, useLocalSearchParams } from 'expo-router'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import { use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native'
import { KeyboardGestureArea } from 'react-native-keyboard-controller'
import Animated, { useAnimatedStyle, ZoomIn, ZoomOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EDITOR } from '../../../core/flow'
import { fade, round } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { nameOfMode } from '../../../src/lib/access'
import { type Focus, useChatTasks } from '../../../src/lib/chatTasks'
import { useChats } from '../../../src/lib/useChats'
import { LEAD, useAgent } from '../../../src/lib/agents'
import { hexOf, markOf } from '../../../src/lib/marks'
import { nameOf, quoteOf } from '../../../src/lib/threads'
import type { Ask, Chat, Message, ThreadLook } from '../../../src/types'
import { Background } from '../Background'
import { AgentFiles } from '../AgentFiles'
import { Aside } from '../Aside'
import { Browser } from '../Browser'
import { ChatTasks, TaskBar } from '../ChatTasks'
import { useConversations } from '../chats'
import { Dock, type DockHandle, hasDraft } from '../Dock'
import { Face } from '../Face'
import { Button } from '../ui/Button'
import { Glass } from '../ui/Glass'
import { haptics } from '../haptics'
import { symbolOf } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Label } from '../ui/Label'
import { Shade } from '../ui/Shade'
import { Thread, type ThreadHandle } from '../Thread'
import { colors, isIOS } from '../theme'
import { ThreadIcon } from '../ThreadIcon'
import { TokenRequest } from '../TokenRequest'
import { useConsent } from '../useConsent'
import { useRise } from '../useRise'
import { Origin } from '../Origin'
import { NewThread, ThreadStart, Welcome } from '../Welcome'

/** Ties the keyboard-dismiss gesture to the message field. */
const INPUT = 'composer'
const NONE: Ask[] = []

export default function ChatScreen() {
  const { workflow } = useLocalSearchParams<{ workflow?: string }>()
  return workflow ? <BoardChat key={workflow} own={workflow} /> : <Conversation />
}

function BoardChat({ own }: { own: string }) {
  const { mirror } = useConversations()
  const chat = useChats(mirror, { own, present: true, onProblem: message => Alert.alert(t('Something went wrong'), message) })
  const { workflows } = useSyncExternalStore(mirror.subscribe, mirror.read)
  if (!workflows.some(flow => flow.chat === own)) return <View style={styles.root}><Label>{t('This workflow no longer exists.')}</Label></View>
  return <Conversation board={chat} own={own} />
}

function Conversation({ board, own }: { board?: ReturnType<typeof useChats>; own?: string }) {
  const { id, fresh } = useLocalSearchParams<{ id?: string; /** Begins a new thread. */ fresh?: string }>()
  const main = useConversations()
  const { server, main: home } = main
  const shared = useSyncExternalStore(main.mirror.subscribe, main.mirror.read)
  const { chats, active, origin, look, setLook, create, line, turn, status, open, send, stop, retry, edit, branch, continuesInCopy, loadPicture, answerChoice, canEdit, react, canReact, access, canSetAccess, asks, answer } = board ?? main
  const { workflows, runs, jobs, turns, tasks, references } = shared
  const [think, setThink] = useState(false)
  const isPreview = useIsPreview()
  // The list passes a chat in the address; once open, the screen shows whichever is active.
  const chat = board ? active : id ? chats.find((one) => one.id === id) ?? null : fresh ? null : active
  const current = chat === active ? turn : undefined
  const agent = board && status?.editor ? EDITOR : LEAD
  const { name: editor } = useAgent(EDITOR)
  const name = board ? agent === EDITOR ? editor : 'Meld Bot' : chat ? nameOf(chat) : t('New thread')
  const waiting = !isPreview && chat === active ? asks : NONE
  const token = status?.safe && waiting[0]?.secret ? waiting[0] : undefined
  useConsent(token ? NONE : waiting, status?.safe ?? false, answer)

  useFocusEffect(useCallback(() => {
    if (board || isPreview || !(id || fresh)) return
    open(id ?? null)
    router.setParams({ id: undefined, fresh: undefined })
  }, [id, fresh, isPreview]))

  const draftId = own ?? chat?.id ?? 'new'
  const slot = `${server.id}/${draftId}`
  const [shown, setShown] = useState(slot)
  const [away, setAway] = useState(false)
  if (shown !== slot) {
    setShown(slot)
    setAway(false)
  }
  const thread = useRef<ThreadHandle>(null)
  const dock = useRef<DockHandle>(null)

  const [aside, setAside] = useState(false)
  const [focus, setFocus] = useState<Focus | null>(null)
  if (focus && focus.chat !== chat?.id) setFocus(null)
  const { list: chatTasks, focused, messages: focusedMessages } = useChatTasks(shared, board ? null : chat, current, focus?.id, aside)
  if (focus && !focused) setFocus(null)
  const openTask = (id: string) => {
    if (!chat || board) return
    setAway(false)
    setAside(false)
    setFocus({ chat: chat.id, id })
  }
  const closeTask = () => {
    setAway(false)
    setFocus(null)
  }
  const openFlow = (id: string) => router.push({ pathname: '/workflows', params: { id } })
  const top = use(HeaderHeightContext) ?? 0

  const stopped = useRef(false)
  const answering = useRef<string | null>(null)
  const chatId = chat?.id ?? null
  const busy = Boolean(current)
  const failed = Boolean(chat?.messages.at(-1)?.error)
  useEffect(() => {
    if (busy) {
      answering.current = chatId
      return
    }
    if (answering.current && answering.current === chatId && !stopped.current) {
      if (failed) haptics.failed()
      else haptics.finished()
    }
    answering.current = null
    stopped.current = false
  }, [busy, chatId, failed])

  const { bottom } = useSafeAreaInsets()
  const rest = Math.max(bottom - 6, 10)
  const rise = useRise(hasDraft(slot), rest)
  const { floor, full } = rise
  const above = useAnimatedStyle(() => ({ transform: [{ translateY: -floor.value - 2 }] }))

  // Changes go to the open chat, so another one shown for a moment offers none.
  const changes = !board && canEdit && chat === active
    ? {
      edit: (message: Message, text: string) => {
        closeTask()
        edit(message, text, think)
      }, branch, continuesInCopy }
    : undefined

  const watch = () => {
    Keyboard.dismiss()
    setAside(true)
  }
  const settle = () => {
    Keyboard.dismiss()
    router.push({ pathname: '/talk', params: { ...(chatId && { chat: chatId }), ...(board && status?.editor && { editor: '1' }) } })
  }
  const shape = (chat: string) => {
    Keyboard.dismiss()
    router.push({ pathname: '/talk', params: { chat, look: '1' } })
  }
  const settling = useRef(settle)
  useEffect(() => {
    settling.current = settle
  })
  const side = !board && chat && !chat.main ? chat : undefined
  const tone = side && hexOf(markOf(side).color)
  const faced = agent === LEAD && Boolean(board || chat?.main)
  const { icon, color } = !board && chat ? chat : {}
  const title = useMemo(() => () => <Title name={name} faced={faced} look={icon && color ? { icon, color } : undefined} onPress={() => settling.current()} />, [name, faced, icon, color])
  /** A clean thread about one message: only the message goes along. */
  const openThread = (message: Message) => {
    if (chat) open(null, { chat: chat.id, message: message.id, text: quoteOf(message) })
  }
  const threadOf = ({ thread }: { thread?: string }) => {
    const found = thread && chats.find((one) => one.id === thread)
    return found ? { chat: found, open: () => open(found.id) } : undefined
  }
  const source = (chat: Chat) => {
    const from = chats.find((one) => one.id === chat.origin?.chat)
    return from ? { source: nameOf(from), onSource: () => open(from.id) } : undefined
  }

  if (isPreview) return <View style={styles.root}>{chat && !(chat.main && chat.messages.length === 0) ? <Thread chat={chat} /> : <Welcome agent={agent} covered={0} onPick={() => {}} />}</View>
  return (
    <>
      {/*
        Android starts hiding the keyboard when the finger reaches the card. On iPhone `offset` attaches to the keyboard
        an invisible strip that made the field jump by itself, so there the gesture starts at the keyboard.
      */}
      <KeyboardGestureArea style={styles.root} interpolator="ios" offset={isIOS ? undefined : full - rise.lift} textInputNativeID={isIOS ? undefined : INPUT}>
        {side && tone && (
          <View style={[styles.threadBar, { marginTop: isIOS ? top : 0, backgroundColor: fade(tone, 0.14) }]}>
            <Press style={styles.summary} onPress={() => shape(side.id)}>
              <View style={[styles.dot, { backgroundColor: tone }]} />
              <View style={styles.details}>
                <Label kind="subheadline" style={styles.name}>{t('Side thread')}</Label>
                <Label kind="footnote" muted numberOfLines={2}>{side.goal || side.title}</Label>
              </View>
            </Press>
            {home && <Button kind="raised" size="small" icon="back" label={t('Main chat')} style={styles.home} onPress={() => open(home.id)} />}
          </View>
        )}
        {chat && (chat.messages.length > 0 || current) ? (
          <HeaderHeightContext value={focused || side ? 0 : top}>
            {focused && <TaskBar task={focused} top={isIOS && !side ? top : 0} onWorkflow={openFlow} onClose={closeTask} />}
            <Thread showBrowser={status?.browser} key={`${chat.id} ${focused?.id ?? ''}`} ref={thread} onAway={setAway} chat={chat} turn={current} line={chat === active ? line : undefined} only={focusedMessages} references={references} onTask={board ? undefined : openTask} rise={rise} onRetry={() => {
              closeTask()
              retry(think)
            }} onPicture={loadPicture} onChoose={(message, answer, reply) => answerChoice(message, answer, reply, think).then(closeTask)} changes={changes} onThread={board ? undefined : openThread} threadOf={board ? undefined : threadOf} head={side && <Origin chat={side} {...source(side)} onEdit={() => shape(side.id)} />} react={canReact && chat === active ? react : undefined} />
          </HeaderHeightContext>
        ) : !board && !chat ? (
          <NewThread look={look} others={chats} onChange={setLook} onCreate={() => void create()} quote={origin?.text} onDrop={() => open(null)} covered={full} onTouch={rise.touch} />
        ) : side ? (
          <HeaderHeightContext value={0}>
            <ThreadStart covered={full} onTouch={rise.touch}><Origin chat={side} {...source(side)} onEdit={() => shape(side.id)} /></ThreadStart>
          </HeaderHeightContext>
        ) : (
          <Welcome key={agent} agent={agent} covered={full} onTouch={rise.touch} onPick={(text) => dock.current?.write(text)} />
        )}
        {isIOS && !side && <Fade />}
        {chat && away && (
          <Animated.View style={[styles.jump, above]} pointerEvents="box-none">
            {/* Glass cannot stand transparency, so the button grows instead of fading in. */}
            <Animated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)}>
              <Round size="large" icon="chevronDown" label={t('Scroll to the end')} onPress={() => thread.current?.toEnd()} />
            </Animated.View>
          </Animated.View>
        )}
        <Dock
          ref={dock}
          slot={slot}
          agent={agent}
          busy={busy}
          suggestion={chat?.next}
          background={
            <>
              {token && <TokenRequest key={token.id} ask={token} onCancel={() => answer(token.id, false)} />}
              {!board && <Background workflows={workflows} runs={runs} jobs={jobs} turns={turns} tasks={tasks} chat={chat?.id} onOpen={openFlow} onTask={openTask} />}
              {canSetAccess && access !== 'normal' && (
                <Button kind="raised" size="small" icon="consent" label={t(nameOfMode(access))} about={t('Permissions in this chat: {mode}', { mode: t(nameOfMode(access)) })} style={styles.mode} onPress={settle} />
              )}
            </>
          }
          inputId={INPUT}
          bottom={rest}
          rise={rise}
          think={think}
          onThink={() => setThink(!think)}
          onSend={({ text, files }) => {
            haptics.sent()
            closeTask()
            send(text.trim(), files, think, agent)
          }}
          onStop={() => {
            if (!active) return
            stopped.current = true
            haptics.stopped()
            stop(active.id)
          }}
        />
      </KeyboardGestureArea>
      <Stack.Screen options={{ title: name, headerTitle: title }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={isIOS ? symbolOf('aside') : asideIcon}
          accessibilityLabel={t('Chat panel')}
          onPress={watch}
        />
      </Stack.Toolbar>
      <Aside open={aside} onClose={() => setAside(false)}>
        {!board && (status?.adapters || status?.workflows) && <ChatTasks tasks={chatTasks} focused={focused?.id} onOpen={openTask} />}
        {status?.desktop && <Button kind="raised" size="small" icon="computer" label={t('Show the whole computer')} style={styles.computer} onPress={() => {
          setAside(false)
          router.push('/computer')
        }} />}
        {(status?.browser || !status?.files) && <Browser key={chatId} chat={chatId ?? undefined} open={aside} />}
        {status?.files === 'on' && <AgentFiles />}
        {status?.files === 'off' && <Label muted>{t('Meld Bot cannot keep files here, because nothing on this server would protect them.')}</Label>}
        {status?.files === 'sealed' && <Label muted>{t("Meld Bot's files are locked with a key that cannot be opened now. They open in the Meldbot window on the computer and account where they were saved.")}</Label>}
      </Aside>
    </>
  )
}

/** The bar has no background, so the chat fades out beneath it towards the top; on iOS 26 the system also blurs it. */
function Fade() {
  const height = use(HeaderHeightContext) ?? 0
  return <Shade height={height + 20} />
}

/** A capsule with the name of the chat in the navigation bar; tapping it opens a sheet with what can be done with it. The main chat shows the face and a thread its icon. */
function Title({ name, faced, look, onPress }: { name: string; faced: boolean; look?: ThreadLook; onPress(): void }) {
  const { width } = useWindowDimensions()
  return (
    <Press label={t('{name}, chat settings', { name })} hitSlop={8} feedback="glass" onPress={onPress}>
      <Glass style={{ ...styles.title, ...(!faced && !look && { paddingLeft: 16 }), maxWidth: width - 150 }}>
        {faced ? <Face agent={LEAD} size={26} variant="flat" /> : look && <ThreadIcon look={look} size={26} />}
        {/* The navigation bar does not grow, so, like the system, it limits text enlargement. */}
        <Label kind="headline" numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.name}>{name}</Label>
      </Glass>
    </Press>
  )
}

const styles = StyleSheet.create({
  threadBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  details: { flex: 1 },
  home: { flexShrink: 0 },
  computer: { alignSelf: 'flex-start', marginBottom: 12 },
  root: { flex: 1, backgroundColor: colors.paper },
  jump: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  mode: { alignSelf: 'flex-start', marginBottom: 6 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6, height: round.float.box, paddingLeft: 6, paddingRight: 16, borderRadius: round.float.box / 2, borderCurve: 'continuous' },
  name: { flexShrink: 1, fontWeight: '600', letterSpacing: -0.25 },
})
