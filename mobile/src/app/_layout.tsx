import { DarkTheme, Stack, ThemeProvider } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { AppState, StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { syncAgents } from '../../../src/lib/agents'
import { type Mirror, openMirror } from '../../../src/lib/mirror'
import { AskHost } from '../ask'
import { ChatsProvider } from '../chats'
import { restoreCode, saveCode } from '../connection'
import { Pair } from '../Pair'
import { storage } from '../storage'
import { colors, hasGlass, isIOS } from '../theme'

/** Lista jest pod każdym ekranem, więc z rozmowy zawsze da się cofnąć gestem. */
export const unstable_settings = { anchor: 'index' }

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.paper, card: colors.paper, text: colors.ink, border: colors.line, primary: colors.ink },
}

// Od iOS 26 pasek sam jest ze szkła; wcześniej dostaje systemowe rozmycie, a treść i tak pod nim przechodzi.
const header = isIOS && !hasGlass
  ? { headerTransparent: true, headerBlurEffect: 'systemChromeMaterialDark', headerLargeStyle: { backgroundColor: 'transparent' } } as const
  : {}

export default function Layout() {
  const [mirror, setMirror] = useState<Mirror | null>(null)
  useEffect(() => {
    let opened: Mirror | null = null
    let gone = false
    void Promise.all([openMirror(storage), restoreCode()]).then(([mirror]) => {
      if (gone) return
      opened = mirror
      mirror.start()
      setMirror(mirror)
    })
    // System zrywa połączenie aplikacji w tle, więc po powrocie łączymy się od razu.
    const listener = AppState.addEventListener('change', (state) => state === 'active' && opened?.wake())
    return () => {
      gone = true
      listener.remove()
      opened?.close()
    }
  }, [])
  return mirror ? <Main mirror={mirror} /> : <Frame><Pair problem={null} onCode={() => {}} onRetry={() => {}} /></Frame>
}

function Main({ mirror }: { mirror: Mirror }) {
  const { status, online } = useSyncExternalStore(mirror.subscribe, mirror.read)
  useEffect(() => {
    if (status) syncAgents(status)
  }, [status])
  // Kto był już połączony, widzi swoje rozmowy także bez sieci.
  if (status && !status.locked) {
    return (
      <Frame>
        <ChatsProvider mirror={mirror}>
          <Screens />
          <AskHost />
        </ChatsProvider>
      </Frame>
    )
  }
  return (
    <Frame>
      <Pair
        problem={status?.locked ? 'code' : online === false ? 'network' : null}
        onCode={(code) => void saveCode(code).then(mirror.refresh)}
        onRetry={mirror.wake}
      />
    </Frame>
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
      {/* Na iPhonie zostają same przyciski; tytuł czyta tylko przycisk wstecz. */}
      <Stack.Screen name="index" options={{ title: 'Meldbot', headerTitle: isIOS ? '' : undefined }} />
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
      <Stack.Screen
        name="agents"
        options={{
          presentation: 'formSheet',
          headerShown: false,
          sheetGrabberVisible: true,
          sheetAllowedDetents: 'fitToContents',
          contentStyle: { backgroundColor: hasGlass ? 'transparent' : colors.raised },
        }}
      />
    </Stack>
  )
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.paper } })
