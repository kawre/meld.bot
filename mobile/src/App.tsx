import { Feather } from '@expo/vector-icons'
import { Onest_400Regular, Onest_500Medium, Onest_600SemiBold, useFonts } from '@expo-google-fonts/onest'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { LEAD, syncAgents, useAgent } from '../../src/lib/agents'
import { getStatus } from '../../src/lib/api'
import { useChats } from '../../src/lib/useChats'
import type { Chat } from '../../src/types'
import { Composer } from './Composer'
import { restoreCode, saveCode } from './connection'
import { Face } from './Face'
import { Menu } from './Menu'
import { Pair } from './Pair'
import { loadChats, usePersisted } from './storage'
import { colors, fonts } from './theme'
import { Thread } from './Thread'

export function App() {
  const [ready] = useFonts({ Onest_400Regular, Onest_500Medium, Onest_600SemiBold })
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
    void loadChats().then(setChats)
    void restoreCode().then(check)
  }, [check])

  return (
    <SafeAreaProvider style={styles.root}>
      <StatusBar style="light" />
      {ready && chats && (state === 'open' ? (
        <Main initial={chats} />
      ) : (
        <KeyboardAvoidingView style={styles.root} behavior="padding">
          <Pair problem={state === 'loading' ? null : state} onCode={(code) => void saveCode(code).then(check)} onRetry={check} />
        </KeyboardAvoidingView>
      ))}
    </SafeAreaProvider>
  )
}

function Main({ initial }: { initial: Chat[] }) {
  // Brak konta albo limit opisuje sama odpowiedź, więc nie przerywamy rozmowy innym ekranem.
  const { chats, active, turn, replying, helping, open, send, stop, retry, remove } = useChats(initial, () => {})
  usePersisted(chats)
  const [picked, setPicked] = useState(LEAD)
  const [text, setText] = useState('')
  const [menu, setMenu] = useState(false)
  const { top, bottom } = useSafeAreaInsets()
  const agent = active ? active.agent ?? LEAD : picked
  const { name } = useAgent(agent)
  const working = [...helping, ...chats.filter(({ id }) => replying.includes(id)).map((chat) => chat.agent ?? LEAD)]

  function start(id: string) {
    setPicked(id)
    open(null)
    setMenu(false)
  }

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <View style={[styles.header, { marginTop: top }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Agenci i rozmowy" hitSlop={8} style={styles.icon} onPress={() => setMenu(true)}>
          <Feather name="menu" size={20} color={colors.ink} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${name}, zmień agenta`} style={styles.island} onPress={() => setMenu(true)}>
          <Face agent={agent} size={34} />
          <Text style={styles.name}>{name}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Nowa rozmowa" hitSlop={8} style={styles.icon} onPress={() => start(agent)}>
          <Feather name="edit" size={18} color={colors.ink} />
        </Pressable>
      </View>
      {active ? (
        <Thread key={active.id} chat={active} turn={turn} onRetry={() => retry(false)} />
      ) : (
        <Welcome agent={agent} onPick={setText} />
      )}
      <View style={{ paddingBottom: Math.max(bottom, 10) }}>
        <Composer
          agent={agent}
          busy={Boolean(turn)}
          text={text}
          onText={setText}
          onSend={(message) => {
            send(message, [], false, agent)
            setText('')
          }}
          onStop={() => active && stop(active.id)}
        />
      </View>
      <Menu
        open={menu}
        agent={agent}
        chats={chats}
        activeId={active?.id}
        working={working}
        onClose={() => setMenu(false)}
        onAgent={start}
        onChat={(id) => {
          open(id)
          setMenu(false)
        }}
        onRemove={remove}
      />
    </KeyboardAvoidingView>
  )
}

/** Pusta rozmowa: sam agent i podpowiedzi. */
function Welcome({ agent, onPick }: { agent: string; onPick(text: string): void }) {
  const { name, role, prompts } = useAgent(agent)
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.welcome} keyboardShouldPersistTaps="handled">
      <Face key={agent} agent={agent} size={210} live />
      <Text style={styles.hero}>{name}</Text>
      <Text style={styles.role}>{role}</Text>
      <View style={styles.prompts}>
        {prompts.map(([title, prompt]) => (
          <Pressable key={title} accessibilityRole="button" style={styles.prompt} onPress={() => onPick(prompt)}>
            <Text style={styles.promptText}>{title}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56, paddingHorizontal: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.raised },
  island: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingLeft: 6, paddingRight: 16, borderRadius: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.raised },
  name: { color: colors.ink, fontFamily: fonts.bold, fontSize: 16 },
  welcome: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  hero: { color: colors.ink, fontFamily: fonts.bold, fontSize: 28 },
  role: { marginTop: 4, color: colors.muted, fontFamily: fonts.regular, fontSize: 16 },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 24 },
  prompt: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.raised },
  promptText: { color: colors.ink, fontFamily: fonts.medium, fontSize: 15 },
})
