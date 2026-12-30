import { HeaderHeightContext } from 'expo-router/react-navigation'
import { type ReactNode, use, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { EDITOR } from '../../core/flow'
import { MAX_GOAL } from '../../core/marks.js'
import { t } from '../../src/i18n'
import { LEAD, useAgent } from '../../src/lib/agents'
import { markOf, templates } from '../../src/lib/marks'
import { startersOf } from '../../src/lib/skills'
import type { Chat, ThreadLook } from '../../src/types'
import { useConversations } from './chats'
import { Face } from './Face'
import { Quote } from './Origin'
import { colors, isIOS, type } from './theme'
import { LookPicker, ThreadIcon } from './ThreadIcon'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { Round } from './ui/Round'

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

type NewThreadProps = Place & {
  look: ThreadLook
  /** Threads already there, so that the new one gets a colour of its own. */
  others: Chat[]
  onChange(look: ThreadLook): void
  onCreate(): void
  /** The thread it is going to hang under. */
  under?: Chat
  /** Puts it on the first level instead. */
  onTop(): void
  /** What goes along from another chat. */
  quote?: string
  onDrop(): void
}

/** A thread before it begins: what it is for and how to recognize it. The first message is enough too. */
export function NewThread({ look, others, onChange, onCreate, under, onTop, quote, onDrop, ...place }: NewThreadProps) {
  const [picking, pick] = useState(false)
  const mark = markOf(look, others)
  const change = (part: ThreadLook) => onChange({ ...look, ...part })
  return (
    <Hello {...place}>
      <Press label={t('Icon and color')} expanded={picking} hitSlop={8} onPress={() => pick(!picking)}><ThreadIcon look={mark} size={76} /></Press>
      <Field bare label={t('Name of the thread')} placeholder={t('e.g. Travel')} maxLength={80} value={look.title ?? ''} onChangeText={(title) => change({ title })} style={styles.name} />
      <Field bare multiline label={t('Purpose')} placeholder={t('What is it for? Meld Bot will keep to it here (optional)')} maxLength={MAX_GOAL} value={look.goal ?? ''} onChangeText={(goal) => change({ goal })} style={styles.goal} />
      {under && (
        <View style={styles.under}>
          <Icon name="fromMain" size={14} color={colors.muted} />
          <Label kind="subheadline" muted numberOfLines={1} style={styles.shrink}>{t('Under: {title}', { title: under.title })}</Label>
          {!quote && <Round kind="plain" size="small" icon="close" label={t('Put it on the first level')} onPress={onTop} />}
        </View>
      )}
      {quote && <Quote text={quote} onDrop={onDrop} />}
      {picking && <LookPicker {...mark} onChange={change} />}
      <View style={styles.prompts}>
        {look.title?.trim() || look.goal?.trim() ? <Button kind="raised" size="medium" icon="add" label={t('Add to the list')} disabled={!look.title?.trim()} onPress={onCreate} />
          : !quote && !under && templates.map(({ name, icon, color, goal }) => (
            <Button key={name} kind="raised" size="medium" lead={<ThreadIcon look={{ icon, color }} size={24} />} label={t(name)} onPress={() => onChange({ title: t(name), icon, color, goal: t(goal) })} />
          ))}
      </View>
    </Hello>
  )
}

/** A thread that waits on the list for its first message. */
export const ThreadStart = ({ children, ...place }: Place & { children: ReactNode }) => <Hello {...place}>{children}</Hello>

function Hello({ title, face, covered, onTouch, children }: Place & { title?: string; face?: boolean; children: ReactNode }) {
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
          {title && <Label kind="title1" style={styles.title}>{title}</Label>}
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
  name: { alignSelf: 'stretch', marginTop: 8, fontSize: type.title1.fontSize, fontWeight: '600', textAlign: 'center' },
  goal: { alignSelf: 'stretch', fontSize: type.subheadline.fontSize, textAlign: 'center' },
  under: { flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '100%' },
  shrink: { flexShrink: 1 },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10 },
})
