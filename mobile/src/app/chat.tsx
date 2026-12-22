import editIcon from '@expo/material-symbols/edit_square.xml'
import { router, Stack, useFocusEffect, useIsPreview, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native'
import { KeyboardGestureArea, KeyboardStickyView } from 'react-native-keyboard-controller'
import { useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LEAD, useAgent } from '../../../src/lib/agents'
import { useConversations } from '../chats'
import { Composer } from '../Composer'
import { Face } from '../Face'
import { haptics } from '../haptics'
import { Icon } from '../Icon'
import { Label } from '../Label'
import { Thread } from '../Thread'
import { colors, isIOS } from '../theme'
import { Welcome } from '../Welcome'

/** Wiąże gest chowania klawiatury z polem wiadomości. */
const INPUT = 'composer'
/** Odstęp pola od otwartej klawiatury. */
const GAP = 8
/** Niewysłane teksty czekają, aż użytkownik wróci do rozmowy. */
const drafts = new Map<string, string>()

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { chats, active, picked, turn, open, start, send, stop, retry } = useConversations()
  const isPreview = useIsPreview()
  // Lista podaje rozmowę w adresie; po otwarciu ekran pokazuje już tę, która jest aktywna.
  const chat = id ? chats.find((one) => one.id === id) ?? null : active
  const current = chat === active ? turn : undefined
  const agent = chat ? chat.agent ?? LEAD : picked
  const { name } = useAgent(agent)

  useFocusEffect(useCallback(() => {
    if (!id || isPreview) return
    open(id)
    router.setParams({ id: undefined })
  }, [id, isPreview]))

  const slot = chat?.id ?? agent
  const [text, setText] = useState(() => drafts.get(slot) ?? '')
  const [shown, setShown] = useState(slot)
  if (shown !== slot) {
    setShown(slot)
    setText(drafts.get(slot) ?? '')
  }
  const write = (value: string) => {
    setText(value)
    if (value) drafts.set(slot, value)
    else drafts.delete(slot)
  }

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
  const [height, setHeight] = useState(54 + rest)
  const covered = useSharedValue(height)
  const measure = ({ nativeEvent }: LayoutChangeEvent) => {
    const next = Math.round(nativeEvent.layout.height)
    setHeight(next)
    covered.value = withTiming(next, { duration: 150 })
  }

  const title = useMemo(() => () => <Title agent={agent} />, [agent])

  if (isPreview) return chat && <View style={styles.root}><Thread chat={chat} /></View>
  return (
    <>
      <KeyboardGestureArea style={styles.root} interpolator="ios" offset={height - rest + GAP} textInputNativeID={INPUT}>
        {chat ? (
          <Thread key={chat.id} chat={chat} turn={current} covered={covered} lift={rest - GAP} onRetry={() => retry(false)} />
        ) : (
          <Welcome key={agent} agent={agent} covered={height} onPick={write} />
        )}
        <KeyboardStickyView style={styles.composer} offset={{ opened: rest - GAP }} onLayout={measure}>
          <Composer
            agent={agent}
            busy={busy}
            text={text}
            inputId={INPUT}
            bottom={rest}
            onText={write}
            onSend={(message) => {
              haptics.sent()
              send(message, [], false, agent)
              write('')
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
        <Stack.Toolbar.Button
          hidden={!chat}
          icon={isIOS ? 'square.and.pencil' : editIcon}
          accessibilityLabel="Nowa rozmowa"
          onPress={() => start(agent)}
        />
      </Stack.Toolbar>
    </>
  )
}

/** Agent w pasku nawigacji; dotknięcie otwiera wybór innego. */
function Title({ agent }: { agent: string }) {
  const { name } = useAgent(agent)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, zmień agenta`}
      hitSlop={8}
      style={({ pressed }) => [styles.title, pressed && styles.dimmed]}
      onPress={() => router.push('/agents')}
    >
      <Face agent={agent} size={32} />
      {/* Pasek nawigacji nie rośnie, więc jak w systemie ogranicza powiększanie tekstu. */}
      <Label kind="headline" numberOfLines={1} maxFontSizeMultiplier={1.3}>{name}</Label>
      <Icon name="chevronDown" size={10} color={colors.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  composer: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dimmed: { opacity: 0.5 },
})
