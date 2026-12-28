import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import type { Question } from './ask-types'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Label } from './ui/Label'
import { Overlay } from './ui/Overlay'

let show: (question: Question) => void = () => {}

/** Android has no system prompt with a text field, so AskHost draws one. iPhone has ask.ios.ts. */
export const ask = (question: Question) => show(question)

export function AskHost() {
  const { top, bottom } = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const [question, setQuestion] = useState<Question | null>(null)
  const [text, setText] = useState('')
  useEffect(() => {
    show = (next) => {
      setText(next.value ?? '')
      setQuestion(next)
    }
    return () => {
      show = () => {}
    }
  }, [])
  if (!question) return null
  const close = () => {
    setText('')
    setQuestion(null)
  }
  const cancel = () => {
    close()
    question.onCancel?.()
  }
  const save = () => {
    if (!text.trim() && !question.empty) return
    close()
    question.onAnswer(text.trim())
  }
  return (
    <Overlay style={[styles.place, { paddingTop: Math.max(top + side, height * 0.1), paddingBottom: bottom + side }]} onClose={cancel}>
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.card} contentContainerStyle={styles.content}>
        <Label kind="title3" accessibilityRole="header">{question.title}</Label>
        {question.note && <Label kind="subheadline" muted>{question.note}</Label>}
        <Field
          autoFocus
          selectTextOnFocus={!question.multiline}
          multiline={question.multiline}
          code={question.secret}
          secureTextEntry={question.secret}
          label={question.title}
          value={text}
          onChangeText={setText}
          // In a field of several lines, Enter starts a new one.
          onSubmitEditing={question.multiline ? undefined : save}
          style={[styles.input, question.multiline && styles.several]}
        />
        <View style={styles.buttons}>
          <Button kind="quiet" size="medium" label={t('Cancel')} onPress={cancel} />
          <Button size="medium" label={question.action} disabled={!text.trim() && !question.empty} onPress={save} />
        </View>
      </ScrollView>
    </Overlay>
  )
}

const styles = StyleSheet.create({
  // High up, so the keyboard does not cover the field.
  place: { alignItems: 'center', paddingHorizontal: side },
  card: { width: '100%', maxWidth: 400, flexGrow: 0, borderColor: colors.edge, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, backgroundColor: colors.raised },
  content: { gap: 14, padding: 20 },
  input: { backgroundColor: colors.paper },
  several: { maxHeight: 160 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, justifyContent: 'flex-end' },
})
