import { HeaderHeightContext } from 'expo-router/react-navigation'
import { use } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useAgent } from '../../src/lib/agents'
import { Face } from './Face'
import { Button } from './ui/Button'
import { Label } from './ui/Label'
import { isIOS } from './theme'

type Props = {
  agent: string
  /** How much of the bottom of the screen the message field covers. */
  covered: number
  /** A finger is on the list, so it can pull the keyboard down. */
  onTouch?(down: boolean): void
  onPick(text: string): void
}

/** An empty chat: just the agent and suggestions. */
export function Welcome({ agent, covered, onTouch, onPick }: Props) {
  const { name, role, intro, prompts } = useAgent(agent)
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
          <Label muted style={styles.role}>{intro ?? role}</Label>
          <View style={styles.prompts}>
            {prompts.map(([title, prompt]) => (
              <Button key={title} kind="raised" size="medium" label={title} onPress={() => onPick(prompt)} />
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
  role: { marginTop: 4, maxWidth: 300, textAlign: 'center' },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 22 },
})
