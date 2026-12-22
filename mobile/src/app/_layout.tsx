import { DarkTheme, Stack, ThemeProvider } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { syncAgents } from '../../../src/lib/agents'
import { getStatus } from '../../../src/lib/api'
import type { Chat } from '../../../src/types'
import { AskHost } from '../ask'
import { ChatsProvider } from '../chats'
import { restoreCode, saveCode } from '../connection'
import { loadLayout } from '../groups'
import { Pair } from '../Pair'
import { loadChats } from '../storage'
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
  const [chats, setChats] = useState<Chat[] | null>(null)
  const [state, setState] = useState<'loading' | 'code' | 'network' | 'open'>('loading')

  const check = useCallback(async () => {
    setState('loading')
    try {
      const status = await getStatus()
      syncAgents(status)
      setState(status.locked ? 'code' : 'open')
    } catch {
      setState('network')
    }
  }, [])
  useEffect(() => {
    void Promise.all([loadChats(), loadLayout()]).then(([chats]) => setChats(chats))
    void restoreCode().then(check)
  }, [check])

  return (
    <GestureHandlerRootView style={styles.root}>
      <KeyboardProvider>
        <ThemeProvider value={theme}>
          <StatusBar style="light" />
          {state === 'open' && chats ? (
            <ChatsProvider initial={chats}>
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
              <AskHost />
            </ChatsProvider>
          ) : (
            <Pair problem={state === 'code' || state === 'network' ? state : null} onCode={(code) => void saveCode(code).then(check)} onRetry={check} />
          )}
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.paper } })
