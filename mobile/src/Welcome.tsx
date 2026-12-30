import { HeaderHeightContext } from 'expo-router/react-navigation'
import { type ReactNode, use } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { EDITOR } from '../../core/flow'
import { t } from '../../src/i18n'
import { LEAD, useAgent } from '../../src/lib/agents'
import { startersOf } from '../../src/lib/skills'
import { useConversations } from './chats'
import { Face } from './Face'
import { Quote } from './Origin'
import { isIOS } from './theme'
import { Button } from './ui/Button'
import { Label } from './ui/Label'

type Place = {
  /** How much of the bottom of the screen the message field covers. */
  covered: number
  /** A finger is on the list, so it can pull the keyboard down. */
  onTouch?(down: boolean): void
}

/** The main chat before anything was said: Meld Bot and suggestions. Beside a board, just what to write. */
export function Welcome({ agent = LEAD, onPick, ...place }: Place & { agent?: string; onPick(text: string): void }) {
  const { greeting, prompts } = useAgent(agent)
  const { status } = useConversations()
  return (
    <Hello {...place} title={greeting} face={agent !== EDITOR}>
      <View style={styles.prompts}>
        {startersOf(prompts, agent === LEAD ? status?.shared?.skills : undefined).map(([title, prompt]) => (
          <Button key={title} kind="raised" size="medium" label={title} onPress={() => onPick(prompt)} />
        ))}
      </View>
    </Hello>
  )
}

/** A thread that begins with the first message. */
export function NewThread({ quote, onDrop, ...place }: Place & { /** What goes along from another chat. */ quote?: string; onDrop(): void }) {
  return (
    <Hello {...place} title={quote ? t('What about this?') : t('What is this thread about?')}>
      {quote ? <Quote text={quote} onDrop={onDrop} /> : <Label muted style={styles.about}>{t('It starts clean. Meld Bot has the same memory, skills and tools here, but the talk stays out of the main chat until you send the outcome there.')}</Label>}
    </Hello>
  )
}

function Hello({ title, face, covered, onTouch, children }: Place & { title: string; face?: boolean; children: ReactNode }) {
  const still = useReducedMotion()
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
        <Animated.View entering={still ? undefined : FadeIn.duration(220)} style={styles.center}>
          {face && <Face agent={LEAD} size={152} variant="flat" />}
          <Label kind="title1" style={styles.title}>{title}</Label>
          {children}
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center' },
  center: { alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 12 },
  title: { marginTop: 8, textAlign: 'center' },
  about: { textAlign: 'center' },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10 },
})
