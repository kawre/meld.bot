import asideIcon from '@expo/material-symbols/dock_to_left.xml'
import moreIcon from '@expo/material-symbols/more_vert.xml'
import { router, Stack, useFocusEffect, useIsPreview, useLocalSearchParams } from 'expo-router'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native'
import { KeyboardGestureArea } from 'react-native-keyboard-controller'
import Animated, { useAnimatedStyle, ZoomIn, ZoomOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { round } from '../../../src/design/tokens'
import { LEAD, useAgent } from '../../../src/lib/agents'
import { Aside } from '../Aside'
import { useConversations } from '../chats'
import { Dock, type DockHandle, hasDraft } from '../Dock'
import { Face } from '../Face'
import { Glass } from '../ui/Glass'
import { haptics } from '../haptics'
import { symbolOf } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Label } from '../ui/Label'
import { Shade } from '../ui/Shade'
import { Thread, type ThreadHandle } from '../Thread'
import { colors, isIOS } from '../theme'
import { useRise } from '../useRise'
import { Welcome } from '../Welcome'

/** Wiąże gest chowania klawiatury z polem wiadomości. */
const INPUT = 'composer'
/** Wspólny szkic nowych rozmów na serwerze, więc zmiana agenta nie gubi tekstu. */
const NEW = 'nowa'

function pickAgent() {
  Keyboard.dismiss()
  router.push('/agents')
}

export default function ChatScreen() {
  const { id, agent: fresh } = useLocalSearchParams<{ id?: string; agent?: string }>()
  const { server, chats, active, picked, turn, open, start, send, stop, retry, actionsOf } = useConversations()
  const isPreview = useIsPreview()
  // Lista podaje w adresie rozmowę albo agenta do nowej; po otwarciu ekran pokazuje już tę, która jest aktywna.
  const chat = id ? chats.find((one) => one.id === id) ?? null : fresh ? null : active
  const current = chat === active ? turn : undefined
  const agent = chat ? chat.agent ?? LEAD : fresh ?? picked
  const { name } = useAgent(agent)

  useFocusEffect(useCallback(() => {
    if (isPreview || !(id || fresh)) return
    if (id) open(id)
    else start(fresh!)
    router.setParams({ id: undefined, agent: undefined })
  }, [id, fresh, isPreview]))

  const slot = `${server.id}/${chat?.id ?? NEW}`
  const [shown, setShown] = useState(slot)
  const [away, setAway] = useState(false)
  if (shown !== slot) {
    setShown(slot)
    setAway(false)
  }
  const thread = useRef<ThreadHandle>(null)
  const dock = useRef<DockHandle>(null)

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

  const [aside, setAside] = useState(false)
  const wide = !chat
  const title = useMemo(() => () => <Title agent={agent} wide={wide} />, [agent, wide])

  if (isPreview) return <View style={styles.root}>{chat ? <Thread chat={chat} /> : <Welcome agent={agent} covered={0} onPick={() => {}} />}</View>
  return (
    <>
      {/*
        Android zaczyna chować klawiaturę, gdy palec dojedzie do karty. Na iPhonie `offset` dokleja do klawiatury
        niewidoczny pas, przez który pole samo przeskakiwało, więc gest zaczyna się tam przy klawiaturze.
      */}
      <KeyboardGestureArea style={styles.root} interpolator="ios" offset={isIOS ? undefined : full - rise.lift} textInputNativeID={isIOS ? undefined : INPUT}>
        {chat ? (
          <Thread key={chat.id} ref={thread} onAway={setAway} chat={chat} turn={current} rise={rise} onRetry={() => retry(false)} />
        ) : (
          <Welcome key={agent} agent={agent} covered={full} onTouch={rise.touch} onPick={(text) => dock.current?.write(text)} />
        )}
        {isIOS && <Fade />}
        {chat && away && (
          <Animated.View style={[styles.jump, above]} pointerEvents="box-none">
            {/* Szkło nie znosi przezroczystości, więc przycisk rośnie, zamiast się rozjaśniać. */}
            <Animated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)}>
              <Round size="large" icon="chevronDown" label="Przewiń na koniec" onPress={() => thread.current?.toEnd()} />
            </Animated.View>
          </Animated.View>
        )}
        <Dock
          ref={dock}
          slot={slot}
          agent={agent}
          busy={busy}
          inputId={INPUT}
          bottom={rest}
          rise={rise}
          onAgent={pickAgent}
          onSend={({ text, files }) => {
            haptics.sent()
            send(text.trim(), files, false, agent)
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
        <Stack.Toolbar.Menu hidden={!chat} icon={isIOS ? symbolOf('more') : moreIcon} accessibilityLabel="Akcje rozmowy">
          <Stack.Toolbar.MenuAction icon={isIOS ? symbolOf('newChat') : undefined} onPress={() => start(agent)}>Nowa rozmowa</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon={isIOS ? symbolOf('clock') : undefined} onPress={() => router.dismissTo({ pathname: '/history', params: { agent } })}>Poprzednie rozmowy</Stack.Toolbar.MenuAction>
          {chat && actionsOf(chat, () => router.back()).map(({ title, icon, destructive, onPress }) => (
            <Stack.Toolbar.MenuAction key={title} icon={isIOS && icon ? symbolOf(icon) : undefined} destructive={destructive} onPress={onPress}>{title}</Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Button
          icon={isIOS ? symbolOf('aside') : asideIcon}
          accessibilityLabel="Panel rozmowy"
          onPress={() => {
            Keyboard.dismiss()
            setAside(true)
          }}
        />
      </Stack.Toolbar>
      <Aside open={aside} onClose={() => setAside(false)} />
    </>
  )
}

/** Pasek nie ma tła, więc rozmowa gaśnie pod nim ku górze; na iOS 26 system jeszcze ją rozmywa. */
function Fade() {
  const height = use(HeaderHeightContext) ?? 0
  return <Shade height={height + 20} />
}

/** Kapsuła z agentem w pasku nawigacji; dotknięcie otwiera okno jego edycji. */
function Title({ agent, wide }: { agent: string; /** Po prawej jest tylko jeden przycisk. */ wide: boolean }) {
  const { name } = useAgent(agent)
  const { width } = useWindowDimensions()
  function edit() {
    Keyboard.dismiss()
    router.push({ pathname: '/agent', params: { id: agent } })
  }
  return (
    <Press label={`${name}, ustawienia agenta`} hitSlop={8} feedback="glass" onPress={edit}>
      <Glass style={{ ...styles.title, maxWidth: width - (wide ? 150 : 224) }}>
        <Face agent={agent} size={26} variant="flat" />
        {/* Pasek nawigacji nie rośnie, więc jak w systemie ogranicza powiększanie tekstu. */}
        <Label kind="headline" numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.name}>{name}</Label>
      </Glass>
    </Press>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  jump: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  title: { flexDirection: 'row', alignItems: 'center', gap: 4, height: round.float.box, paddingLeft: 6, paddingRight: 16, borderRadius: round.float.box / 2, borderCurve: 'continuous' },
  name: { flexShrink: 1 },
})
