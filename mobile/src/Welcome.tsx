import { HeaderHeightContext } from 'expo-router/react-navigation'
import { use } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useAgent } from '../../src/lib/agents'
import { Face } from './Face'
import { Label } from './Label'
import { colors, isIOS } from './theme'

type Props = {
  agent: string
  /** Ile dołu ekranu zasłania pole wiadomości. */
  covered: number
  /** Palec na liście, więc może ściągać klawiaturę. */
  onTouch?(down: boolean): void
  onPick(text: string): void
}

/** Pusta rozmowa: sam agent i podpowiedzi. */
export function Welcome({ agent, covered, onTouch, onPick }: Props) {
  const { name, role, prompts } = useAgent(agent)
  const top = use(HeaderHeightContext) ?? 0
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
        onScrollBeginDrag={() => onTouch?.(true)}
        onScrollEndDrag={() => onTouch?.(false)}
        contentContainerStyle={[styles.content, { paddingTop: isIOS ? top : 0, paddingBottom: covered }]}
      >
        <Animated.View entering={FadeIn.duration(220)} style={styles.center}>
          <Face agent={agent} size={190} />
          <Label kind="title1">{name}</Label>
          <Label muted style={styles.role}>{role}</Label>
          <View style={styles.prompts}>
            {prompts.map(([title, prompt]) => (
              <Pressable
                key={title}
                accessibilityRole="button"
                style={({ pressed }) => [styles.prompt, pressed && styles.pressed]}
                onPress={() => onPick(prompt)}
              >
                <Label kind="subheadline" style={styles.promptText}>{title}</Label>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center' },
  center: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  role: { marginTop: 2 },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 22 },
  prompt: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 22, backgroundColor: colors.raised },
  pressed: { backgroundColor: colors.pressed },
  promptText: { fontWeight: '500' },
})
