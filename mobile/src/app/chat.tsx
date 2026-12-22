import moreIcon from '@expo/material-symbols/more_vert.xml'
import { router, Stack, useFocusEffect, useIsPreview, useLocalSearchParams } from 'expo-router'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { KeyboardEvents, KeyboardGestureArea, KeyboardStickyView } from 'react-native-keyboard-controller'
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn, ZoomOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LEAD, useAgent } from '../../../src/lib/agents'
import { useConversations } from '../chats'
import { Composer, type Draft, useCard } from '../Composer'
import { Face } from '../Face'
import { Glass } from '../Glass'
import { haptics } from '../haptics'
import { Icon } from '../Icon'
import { Label } from '../Label'
import { Thread, type ThreadHandle } from '../Thread'
import { colors, hasGlass, isIOS } from '../theme'
import { Welcome } from '../Welcome'

/** Wiąże gest chowania klawiatury z polem wiadomości. */
const INPUT = 'composer'
/** Miejsce nad kartą, w którym gaśnie rozmowa. */
const TOP = 8
/** Odstęp pola od otwartej klawiatury. */
const GAP = 8
/** Klawiatura potrzebuje chwili, żeby się zapowiedzieć; z fizyczną nie pokaże się wcale. */
const WAIT = 350
const EMPTY: Draft = { text: '', files: [] }
/** Niewysłane wiadomości czekają, aż użytkownik wróci do rozmowy. */
const drafts = new Map<string, Draft>()
/** Wspólny szkic nowych rozmów, więc zmiana agenta nie gubi tekstu. */
const NEW = 'nowa'

function pickAgent() {
  Keyboard.dismiss()
  router.push('/agents')
}

export default function ChatScreen() {
  const { id, agent: fresh } = useLocalSearchParams<{ id?: string; agent?: string }>()
  const { chats, active, picked, turn, open, start, send, stop, retry, actionsOf } = useConversations()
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

  const slot = chat?.id ?? NEW
  const [draft, setDraft] = useState(() => drafts.get(slot) ?? EMPTY)
  const [shown, setShown] = useState(slot)
  const [away, setAway] = useState(false)
  if (shown !== slot) {
    setShown(slot)
    setDraft(drafts.get(slot) ?? EMPTY)
    setAway(false)
  }
  useEffect(() => {
    if (draft.text || draft.files.length > 0) drafts.set(shown, draft)
    else drafts.delete(shown)
  }, [draft, shown])
  const write = (text: string) => setDraft((now) => ({ ...now, text }))
  const thread = useRef<ThreadHandle>(null)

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
  const { field, row } = useCard()
  const [content, setContent] = useState(field)
  const [focused, setFocused] = useState(false)
  const [keyboard, setKeyboard] = useState(false)
  const wide = focused || draft.text !== '' || draft.files.length > 0
  const spread = useSharedValue(wide ? 1 : 0)
  useEffect(() => {
    spread.value = withSpring(wide ? 1 : 0, { duration: 340, dampingRatio: 1 })
  }, [wide, spread])
  useEffect(() => {
    const listeners = [
      KeyboardEvents.addListener('keyboardWillShow', () => setKeyboard(true)),
      KeyboardEvents.addListener('keyboardDidHide', () => setKeyboard(false)),
    ]
    return () => listeners.forEach((listener) => listener.remove())
  }, [])

  // Karta zwykle rozwija się razem z klawiaturą. Wtedy rozmowa jedzie w górę jednym systemowym ruchem, od razu
  // o tyle wyżej (`lift`), a miejsce pod nią zmienia się osobno tylko przy schowanej klawiaturze.
  const [tall, setTall] = useState(wide)
  useEffect(() => {
    if (keyboard) return
    const timer = setTimeout(() => setTall(wide), focused ? WAIT : 0)
    return () => clearTimeout(timer)
  }, [keyboard, wide, focused])
  const full = TOP + content + row + rest
  const height = wide ? full : full - field
  const under = tall ? full : full - field
  const covered = useSharedValue(under)
  useEffect(() => {
    covered.value = withTiming(under, { duration: 150 })
  }, [under, covered])
  const above = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - spread.value) * field - full - 2 }] }), [field, full])

  const title = useMemo(() => () => <Title agent={agent} />, [agent])

  if (isPreview) return <View style={styles.root}>{chat ? <Thread chat={chat} /> : <Welcome agent={agent} covered={0} onPick={() => {}} />}</View>
  return (
    <>
      <KeyboardGestureArea style={styles.root} interpolator="ios" offset={height - rest + GAP} textInputNativeID={INPUT}>
        {chat ? (
          <Thread key={chat.id} ref={thread} onAway={setAway} chat={chat} turn={current} covered={covered} lift={rest - GAP - (tall ? 0 : field)} onRetry={() => retry(false)} />
        ) : (
          <Welcome key={agent} agent={agent} covered={full} onPick={write} />
        )}
        {isIOS && <Shade />}
        {chat && away && (
          <KeyboardStickyView style={styles.jump} offset={{ opened: rest - GAP }} pointerEvents="box-none">
            {/* Szkło nie znosi przezroczystości, więc przycisk rośnie, zamiast się rozjaśniać. */}
            <Animated.View style={above}>
              <Animated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)}>
                <Pressable accessibilityRole="button" accessibilityLabel="Przewiń na koniec" hitSlop={8} onPress={() => thread.current?.toEnd()}>
                  <Glass style={styles.jumpGlass}><Icon name="chevronDown" size={15} /></Glass>
                </Pressable>
              </Animated.View>
            </Animated.View>
          </KeyboardStickyView>
        )}
        <KeyboardStickyView style={styles.composer} offset={{ opened: rest - GAP }}>
          <Composer
            agent={agent}
            busy={busy}
            draft={draft}
            inputId={INPUT}
            bottom={rest}
            open={wide}
            spread={spread}
            onFocus={setFocused}
            onContent={setContent}
            onText={write}
            onFiles={(change) => setDraft((now) => ({ ...now, files: change(now.files) }))}
            onAgent={pickAgent}
            onSend={() => {
              haptics.sent()
              send(draft.text.trim(), draft.files, false, agent)
              drafts.delete(slot)
              setDraft(EMPTY)
            }}
            onStop={() => {
              if (!active) return
              stopped.current = true
              haptics.stopped()
              stop(active.id)
            }}
          />
        </KeyboardStickyView>
      </KeyboardGestureArea>
      <Stack.Screen options={{ title: name, headerTitle: title }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu hidden={!chat} icon={isIOS ? 'ellipsis' : moreIcon} accessibilityLabel="Akcje rozmowy">
          <Stack.Toolbar.MenuAction icon={isIOS ? 'square.and.pencil' : undefined} onPress={() => start(agent)}>Nowa rozmowa</Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon={isIOS ? 'clock' : undefined} onPress={() => router.dismissTo({ pathname: '/history', params: { agent } })}>Poprzednie rozmowy</Stack.Toolbar.MenuAction>
          {chat && actionsOf(chat, () => router.back()).map(({ title, symbol, destructive, onPress }) => (
            <Stack.Toolbar.MenuAction key={title} icon={isIOS ? symbol : undefined} destructive={destructive} onPress={onPress}>{title}</Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    </>
  )
}

/** Pasek nie ma tła, więc rozmowa gaśnie pod nim ku górze; na iOS 26 system jeszcze ją rozmywa. */
function Shade() {
  const height = use(HeaderHeightContext) ?? 0
  return <View style={[styles.shade, { height: height + 20 }]} pointerEvents="none" />
}

/** Kapsuła z agentem w pasku nawigacji; dotknięcie otwiera wybór innego. */
function Title({ agent }: { agent: string }) {
  const { name } = useAgent(agent)
  const { width } = useWindowDimensions()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, zmień agenta`}
      hitSlop={8}
      style={({ pressed }) => pressed && !hasGlass && styles.dimmed}
      onPress={pickAgent}
    >
      <Glass style={{ ...styles.title, maxWidth: width - 150 }}>
        <Face agent={agent} size={36} />
        {/* Pasek nawigacji nie rośnie, więc jak w systemie ogranicza powiększanie tekstu. */}
        <Label kind="headline" numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.name}>{name}</Label>
      </Glass>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  composer: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  jump: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  jumpGlass: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  shade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundImage: 'linear-gradient(to bottom, rgba(18, 18, 18, 0.92), rgba(18, 18, 18, 0.7) 55%, rgba(18, 18, 18, 0))',
  },
  title: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 44, paddingLeft: 6, paddingRight: 16, borderRadius: 22, borderCurve: 'continuous' },
  name: { flexShrink: 1 },
  dimmed: { opacity: 0.5 },
})
