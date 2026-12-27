import { useReducedMotion } from 'react-native-reanimated'
import { getLocales } from 'expo-localization'
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { type ReactNode, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { Alert, AppState, StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { pickLanguage, setLanguage, t } from '../../../src/i18n'
import { syncAgents } from '../../../src/lib/agents'
import { AskHost } from '../ask'
import { ChatsProvider } from '../chats'
import { ServersHost } from '../connect/Servers'
import { servers, session, start } from '../connection'
import { readLanguage } from '../look'
import { Pair } from '../Pair'
import { canPush, onTapped, pendingMessage, push } from '../push'
import type { Session } from '../session'
import { colors, hasGlass, isIOS, scheme } from '../theme'

setLanguage(pickLanguage(readLanguage(), getLocales().map(({ languageTag }) => languageTag)))

/** The list is under every screen, so a chat can always be left with the back gesture. */
export const unstable_settings = { anchor: '(home)' }

const base = scheme === 'dark' ? DarkTheme : DefaultTheme
const theme = {
  ...base,
  colors: { ...base.colors, background: colors.paper, card: colors.paper, text: colors.ink, border: colors.line, primary: colors.tint },
}

// Since iOS 26 the bar is glass by itself; earlier it gets the system blur, and content passes beneath it either way.
const header = isIOS && !hasGlass
  ? { headerTransparent: true, headerBlurEffect: scheme === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight', headerLargeStyle: { backgroundColor: 'transparent' } } as const
  : {}

/** A bottom sheet as tall as its content. */
const sheet = {
  presentation: 'formSheet',
  headerShown: false,
  sheetGrabberVisible: true,
  sheetAllowedDetents: 'fitToContents',
  contentStyle: { backgroundColor: hasGlass ? 'transparent' : colors.raised },
} as const

export default function Layout() {
  const opened = useSyncExternalStore(session.subscribe, session.read)
  const list = useSyncExternalStore(servers.subscribe, servers.all)
  const [tapped, setTapped] = useState<string>()
  useEffect(() => {
    const started = start()
    const leave = onTapped(async ({ chat, place }) => {
      await started
      if (place && place !== servers.current()?.id && servers.all().some(({ id }) => id === place)) {
        await servers.pick(place)
        await session.open()
      }
      setTapped(chat)
    })
    // The system drops a background app's connection, so we reconnect right after returning.
    const listener = AppState.addEventListener('change', (state) => void (state === 'active' ? session.wake() : session.flush()))
    return () => {
      leave()
      listener.remove()
      void session.close()
    }
  }, [])
  return (
    <Frame>
      {/* A new mirror is a new server, so nothing from the previous one may stay on the screen. */}
      {opened ? <Main key={opened.visit} {...opened} tapped={tapped} onOpened={() => setTapped(undefined)} /> : <Pair server={null} problem={list.length === 0 ? 'none' : null} onRetry={() => {}} />}
      <ServersHost />
      <AskHost />
    </Frame>
  )
}

function Main({ server, mirror, connection, tapped, onOpened }: Session & { tapped?: string; onOpened(): void }) {
  const { status, online, chats } = useSyncExternalStore(mirror.subscribe, mirror.read)
  // Before the first draw, so agents from another server do not flash.
  useLayoutEffect(() => {
    if (status) syncAgents(status)
  }, [status])
  useEffect(() => {
    if (status?.name) void servers.rename(server.id, status.name)
  }, [status?.name, server.id])
  useEffect(() => {
    if (status?.locked && !server.locked && server.id === servers.current()?.id) void servers.lock()
  }, [status?.locked, server.locked, server.id])
  const key = status?.push
  useEffect(() => {
    if (!canPush || !online || status?.locked || server.locked) return
    void push.reconnect(key ? server.id : undefined).catch(() => {
      Alert.alert(t('Notifications'), pendingMessage() ?? t('Notification settings could not sync.'))
    })
  }, [online, key, status?.locked, server])
  const inside = Boolean(status && !status.locked && !server.locked)
  const wanted = tapped ? chats.find(({ id }) => id === tapped) : undefined
  useEffect(() => {
    if (!inside || !tapped || (!wanted && !online)) return
    if (wanted?.workflow) router.navigate({ pathname: '/workflows', params: { id: wanted.workflow } })
    else if (wanted) router.navigate({ pathname: '/chat', params: { id: wanted.id } })
    onOpened()
  }, [inside, tapped, wanted?.id, online])
  if (server.locked) return <Pair server={server} problem="code" onRetry={() => {}} />
  // Anyone who has connected before sees their chats offline too.
  if (status && !status.locked) {
    return (
      <ChatsProvider server={server} mirror={mirror} connection={connection}>
        <Screens />
      </ChatsProvider>
    )
  }
  return (
    <Pair
      server={server}
      problem={status?.locked ? 'code' : online === false ? 'network' : null}
      onRetry={mirror.wake}
    />
  )
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={styles.root}>
      <KeyboardProvider>
        <ThemeProvider value={theme}>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          {children}
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

function Screens() {
  const still = useReducedMotion()
  return (
    <Stack screenOptions={{ ...header, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
      {/* Only the back button reads the title. */}
      <Stack.Screen name="(home)" options={{ title: 'Meldbot', headerShown: false }} />
      <Stack.Screen
        name="chat"
        options={{
          title: '',
          headerTitleAlign: 'center',
          // Just floating buttons, with no bar beneath; the screen draws the fade.
          headerBlurEffect: 'none',
          scrollEdgeEffects: { top: 'soft' },
        }}
      />
      <Stack.Screen name="computer" />
      <Stack.Screen name="agents" options={still ? { ...sheet, animation: 'none' } : sheet} />
      {/* A longer form, so it is tall from the start; on iPhone dragging down closes it too. */}
      <Stack.Screen name="agent" options={{ presentation: 'modal', animation: still ? 'none' : isIOS ? 'default' : 'slide_from_bottom', headerShown: false }} />
      <Stack.Screen name="filter" options={still ? { ...sheet, animation: 'none' } : sheet} />
    </Stack>
  )
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.paper } })
