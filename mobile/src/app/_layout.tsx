import { DarkTheme, Stack, ThemeProvider } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { type ReactNode, useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { AppState, StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { syncAgents } from '../../../src/lib/agents'
import { AskHost } from '../ask'
import { ChatsProvider } from '../chats'
import { ServersHost } from '../connect/Servers'
import { servers, session, start } from '../connection'
import { Pair } from '../Pair'
import type { Session } from '../session'
import { colors, hasGlass, isIOS } from '../theme'

/** Lista jest pod każdym ekranem, więc z rozmowy zawsze da się cofnąć gestem. */
export const unstable_settings = { anchor: '(home)' }

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.paper, card: colors.paper, text: colors.ink, border: colors.line, primary: colors.ink },
}

// Od iOS 26 pasek sam jest ze szkła; wcześniej dostaje systemowe rozmycie, a treść i tak pod nim przechodzi.
const header = isIOS && !hasGlass
  ? { headerTransparent: true, headerBlurEffect: 'systemChromeMaterialDark', headerLargeStyle: { backgroundColor: 'transparent' } } as const
  : {}

/** Arkusz od dołu, wysoki na tyle, ile ma treści. */
const sheet = {
  presentation: 'formSheet',
  headerShown: false,
  sheetGrabberVisible: true,
  sheetAllowedDetents: 'fitToContents',
  contentStyle: { backgroundColor: hasGlass ? 'transparent' : colors.raised },
} as const

export default function Layout() {
  const opened = useSyncExternalStore(session.subscribe, session.read)
  useEffect(() => {
    void start()
    // System zrywa połączenie aplikacji w tle, więc po powrocie łączymy się od razu.
    const listener = AppState.addEventListener('change', (state) => void (state === 'active' ? session.wake() : session.flush()))
    return () => {
      listener.remove()
      void session.close()
    }
  }, [])
  return (
    <Frame>
      {/* Nowe lustro to nowy serwer, więc nic z poprzedniego nie może zostać na ekranie. */}
      {opened ? <Main key={opened.visit} {...opened} /> : <Pair server={null} problem={null} onRetry={() => {}} />}
      <ServersHost />
    </Frame>
  )
}

function Main({ server, mirror, connection }: Session) {
  const { status, online } = useSyncExternalStore(mirror.subscribe, mirror.read)
  // Przed pierwszym rysowaniem, żeby nie mignęli agenci z innego serwera.
  useLayoutEffect(() => {
    if (status) syncAgents(status)
  }, [status])
  useEffect(() => {
    if (status?.name) void servers.rename(server.id, status.name)
  }, [status?.name, server.id])
  // Kto był już połączony, widzi swoje rozmowy także bez sieci.
  if (status && !status.locked) {
    return (
      <ChatsProvider server={server} mirror={mirror} connection={connection}>
        <Screens />
        <AskHost />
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
          <StatusBar style="light" />
          {children}
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

function Screens() {
  return (
    <Stack screenOptions={{ ...header, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
      {/* Tytuł czyta tylko przycisk wstecz. */}
      <Stack.Screen name="(home)" options={{ title: 'Meldbot', headerShown: false }} />
      <Stack.Screen
        name="chat"
        options={{
          title: '',
          headerTitleAlign: 'center',
          // Same pływające przyciski, bez paska pod nimi; przygaszenie rysuje ekran.
          headerBlurEffect: 'none',
          scrollEdgeEffects: { top: 'soft' },
        }}
      />
      <Stack.Screen name="agents" options={sheet} />
      {/* Dłuższy formularz, więc od razu wysoki; na iPhonie zamyka go też przeciągnięcie w dół. */}
      <Stack.Screen name="agent" options={{ presentation: 'modal', animation: isIOS ? 'default' : 'slide_from_bottom', headerShown: false }} />
      <Stack.Screen name="filter" options={sheet} />
    </Stack>
  )
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.paper } })
