import { useEffect, useState } from 'react'
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native'
import type { Question } from './ask-types'
import { Label } from './Label'
import { colors, type } from './theme'

let show: (question: Question) => void = () => {}

/** Android nie ma systemowego okienka z polem tekstowym, więc rysuje je AskHost. iPhone ma ask.ios.ts. */
export const ask = (question: Question) => show(question)

export function AskHost() {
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
  const close = () => setQuestion(null)
  const save = () => {
    if (!text.trim()) return
    close()
    question.onAnswer(text.trim())
  }
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <Pressable accessible={false} style={styles.shade} onPress={close}>
        <Pressable accessible={false} style={styles.card}>
          <Label kind="title3">{question.title}</Label>
          <TextInput
            autoFocus
            selectTextOnFocus
            accessibilityLabel={question.title}
            value={text}
            onChangeText={setText}
            onSubmitEditing={save}
            selectionColor={colors.ink}
            style={styles.input}
          />
          <View style={styles.buttons}>
            <Pressable accessibilityRole="button" style={styles.button} onPress={close}><Label kind="subheadline" muted>Anuluj</Label></Pressable>
            <Pressable accessibilityRole="button" disabled={!text.trim()} style={styles.button} onPress={save}>
              <Label kind="subheadline" muted={!text.trim()}>{question.action}</Label>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = StyleSheet.create({
  // Wysoko, żeby klawiatura nie zasłoniła pola.
  shade: { flex: 1, alignItems: 'center', paddingTop: '40%', paddingHorizontal: 24, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  card: { width: '100%', maxWidth: 400, gap: 16, padding: 22, paddingBottom: 10, borderRadius: 26, backgroundColor: colors.raised },
  input: { ...type.body, color: colors.ink, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, backgroundColor: colors.pressed },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end' },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 },
})
