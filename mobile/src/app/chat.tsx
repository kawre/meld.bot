import asideIcon from '@expo/material-symbols/dock_to_left.xml'
import { router, Stack, useFocusEffect, useIsPreview, useLocalSearchParams } from 'expo-router'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import { use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native'
import { KeyboardGestureArea } from 'react-native-keyboard-controller'
import Animated, { useAnimatedStyle, ZoomIn, ZoomOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EDITOR } from '../../../core/flow'
import { round } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { nameOfMode } from '../../../src/lib/access'
import { type Focus, useChatTasks } from '../../../src/lib/chatTasks'
import { useChats } from '../../../src/lib/useChats'
import { LEAD, useAgent } from '../../../src/lib/agents'
import type { Ask, Message } from '../../../src/types'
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
import { Icon, symbolOf } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Label } from '../ui/Label'
import { Shade } from '../ui/Shade'
import { Thread, type ThreadHandle } from '../Thread'
import { colors, isIOS } from '../theme'
import { TokenRequest } from '../TokenRequest'
import { useConsent } from '../useConsent'
import { useRise } from '../useRise'
import { Welcome } from '../Welcome'

/** Ties the keyboard-dismiss gesture to the message field. */
const INPUT = 'composer'
/** A shared draft for new chats on the server, so switching agents does not lose the text. */
const NEW = 'new'
const NONE: Ask[] = []

function pickAgent() {
  Keyboard.dismiss()
  router.push('/agents')
}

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
  const { id, agent: fresh } = useLocalSearchParams<{ id?: string; agent?: string }>()
  const main = useConversations()
  const { server, picked, start } = main
  const shared = useSyncExternalStore(main.mirror.subscribe, main.mirror.read)
  const { chats, active, line, turn, status, open, send, stop, retry, edit, branch, continuesInCopy, loadPicture, answerChoice, canEdit, react, canReact, access, canSetAccess, asks, answer } = board ?? main
  const { workflows, runs, jobs, turns, tasks, references } = shared
  const [think, setThink] = useState(false)
  const { builder } = useLocalSearchParams<{ builder?: string }>()
  const isPreview = useIsPreview()
  // The list passes a chat, or an agent for a new one, in the address; once open, the screen shows whichever is active.
  const chat = board ? active : id ? chats.find((one) => one.id === id) ?? null : fresh ? null : active
  const current = chat === active ? turn : undefined
  const agent = board ? (status?.editor && EDITOR) || builder || chat?.agent || LEAD : chat ? chat.agent ?? LEAD : fresh ?? picked
  const { name } = useAgent(agent)
  const waiting = !isPreview && chat === active ? asks : NONE
  const token = status?.safe && waiting[0]?.secret ? waiting[0] : undefined
  useConsent(token ? NONE : waiting, status?.safe ?? false, answer)

  useFocusEffect(useCallback(() => {
    if (board || isPreview || !(id || fresh)) return
    if (id) open(id)
    else start(fresh!)
    router.setParams({ id: undefined, agent: undefined })
  }, [id, fresh, isPreview]))

  const slot = `${server.id}/${own ?? chat?.id ?? NEW}`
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
    router.push({ pathname: '/agent', params: { id: agent, ...(chatId && { chat: chatId }) } })
  }
  const title = useMemo(() => () => <Title agent={agent} chat={chatId} />, [agent, chatId])

  if (isPreview) return <View style={styles.root}>{chat ? <Thread chat={chat} /> : <Welcome agent={agent} covered={0} onPick={() => {}} />}</View>
  return (
    <>
      {/*
        Android starts hiding the keyboard when the finger reaches the card. On iPhone `offset` attaches to the keyboard
        an invisible strip that made the field jump by itself, so there the gesture starts at the keyboard.
      */}
      <KeyboardGestureArea style={styles.root} interpolator="ios" offset={isIOS ? undefined : full - rise.lift} textInputNativeID={isIOS ? undefined : INPUT}>
        {chat ? (
          <HeaderHeightContext value={focused ? 0 : top}>
            {focused && <TaskBar task={focused} top={isIOS ? top : 0} onWorkflow={openFlow} onClose={closeTask} />}
            <Thread showBrowser={status?.browser} key={`${chat.id} ${focused?.id ?? ''}`} ref={thread} onAway={setAway} chat={chat} turn={current} line={chat === active ? line : undefined} only={focusedMessages} references={references} onTask={board ? undefined : openTask} rise={rise} onRetry={() => {
              closeTask()
              retry(think)
            }} onPicture={loadPicture} onChoose={(message, answer, reply) => answerChoice(message, answer, reply, think).then(closeTask)} changes={changes} react={canReact && chat === active ? react : undefined} />
          </HeaderHeightContext>
        ) : (
          <Welcome key={agent} agent={agent} covered={full} onTouch={rise.touch} onPick={(text) => dock.current?.write(text)} />
        )}
        {isIOS && <Fade />}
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
          onAgent={board && status?.editor ? () => router.push({ pathname: '/agent', params: { id: EDITOR } }) : board ? () => router.push({ pathname: '/agents', params: { workflow: own } }) : pickAgent}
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
        {status?.files === 'on' && <AgentFiles key={agent} agent={agent} />}
        {status?.files === 'off' && <Label muted>{t('Agents cannot keep files here, because nothing on this server would protect them from other agents.')}</Label>}
        {status?.files === 'sealed' && <Label muted>{t("Agents' files are locked with a key that cannot be opened now. They open in the Meldbot window on the computer and account where they were saved.")}</Label>}
      </Aside>
    </>
  )
}

/** The bar has no background, so the chat fades out beneath it towards the top; on iOS 26 the system also blurs it. */
function Fade() {
  const height = use(HeaderHeightContext) ?? 0
  return <Shade canvas height={height + 20} />
}

/** A capsule with the agent in the navigation bar; tapping it opens a sheet with the chat's actions and agent editing. */
function Title({ agent, chat }: { agent: string; chat: string | null }) {
  const { name } = useAgent(agent)
  const { width } = useWindowDimensions()
  function edit() {
    Keyboard.dismiss()
    router.push({ pathname: '/agent', params: { id: agent, ...(chat && { chat }) } })
  }
  return (
    <Press label={t(chat ? '{name}, chat and agent settings' : '{name}, agent settings', { name })} hitSlop={8} feedback="glass" onPress={edit}>
      <Glass style={{ ...styles.title, ...(agent === EDITOR && { paddingLeft: 16 }), maxWidth: width - 150 }}>
        {agent !== EDITOR && <Face agent={agent} size={34} variant="flat" />}
        {/* The navigation bar does not grow, so, like the system, it limits text enlargement. */}
        <Label kind="headline" numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.name}>{name}</Label>
        <Icon name="chevronDown" size={11} fixed color={colors.muted} />
      </Glass>
    </Press>
  )
}

const styles = StyleSheet.create({
  computer: { alignSelf: 'flex-start', marginBottom: 12 },
  root: { flex: 1, backgroundColor: colors.canvas },
  jump: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  mode: { alignSelf: 'flex-start', marginBottom: 6 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 4, height: round.float.box, paddingLeft: 6, paddingRight: 12, borderRadius: round.float.box / 2, borderCurve: 'continuous' },
  name: { flexShrink: 1, fontWeight: '600', letterSpacing: -0.25 },
})
