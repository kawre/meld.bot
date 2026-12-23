import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { control, round, side } from '../../../src/design/tokens'
import { agentColors, LEAD, useAgent } from '../../../src/lib/agents'
import { useAccounts } from '../../../src/lib/useAccounts'
import { useAgentDraft } from '../../../src/lib/useAgentDraft'
import { shapes } from '../../../src/skin/bloub/values'
import type { Status } from '../../../src/types'
import { useConversations } from '../chats'
import { Face } from '../Face'
import { haptics } from '../haptics'
import { ModelPicker } from '../ModelPicker'
import { colors, isIOS } from '../theme'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Label } from '../ui/Label'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Switch } from '../ui/Switch'

const close = () => router.back()

/** Okno edycji agenta, wysuwane z dołu po dotknięciu kapsuły w rozmowie. */
export default function AgentScreen() {
  const { id = LEAD } = useLocalSearchParams<{ id?: string }>()
  const { status } = useConversations()
  const { name } = useAgent(id)
  if (status?.editable && status.agents[id]) return <Editor id={id} status={status} />
  return (
    <View style={styles.root}>
      <Bar title={name} />
      <View style={styles.closed}>
        <Face agent={id} size={112} />
        <Label muted style={styles.center}>Tego agenta nie można zmienić z telefonu.</Label>
      </View>
    </View>
  )
}

function Bar({ title, busy, onSave }: { title: string; busy?: boolean; onSave?: () => void }) {
  const { top } = useSafeAreaInsets()
  return (
    <View style={[styles.bar, { paddingTop: isIOS ? 16 : top + 8 }]}>
      <Round icon="close" label="Zamknij" onPress={close} />
      <Label kind="headline" accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.title}>{title}</Label>
      {onSave ? <Round icon="check" label="Zapisz" disabled={busy} onPress={onSave} /> : <View style={styles.gap} />}
    </View>
  )
}

function Editor({ id, status }: { id: string; status: Status }) {
  const { connection, setStatus } = useConversations()
  const { accounts } = useAccounts(status, connection)
  const { saved, job, setJob, look, change, own, note, ...draft } = useAgentDraft({ agent: id, status, shape: shapes[0], to: connection })
  const [think, setThink] = useState(saved?.think ?? false)
  const [notes, setNotes] = useState(saved?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const { bottom } = useSafeAreaInsets()

  async function run(job: () => Promise<Status>) {
    if (busy) return
    setBusy(true)
    try {
      setStatus(await job())
      haptics.finished()
      close()
    } catch (reason) {
      haptics.failed()
      setBusy(false)
      Alert.alert('Nie udało się', (reason as Error).message)
    }
  }
  function save() {
    if (own && !(look.name.trim() && look.role.trim())) return Alert.alert('Brakuje opisu', 'Wpisz imię agenta i to, w czym pomaga.')
    void run(async () => (await draft.save({ think, notes })).status)
  }
  const askRemove = () =>
    Alert.alert('Usunąć agenta?', `${look.name}\n\nJego rozmowy przejmie Meld Bot.`, [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: () => void run(() => draft.remove(id)) },
    ])

  return (
    <View style={styles.root}>
      <Bar title={look.name || 'Agent'} busy={busy} onSave={save} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}>
        <View style={styles.look}>
          <Face look={{ ...look, expression: 'curious' }} size={112} />
          {own && (
            <>
              <View style={styles.colors} accessibilityLabel="Kolor">
                {agentColors.map((color, index) => (
                  <Press key={color} label={`Kolor ${index + 1}`} selected={look.color === color} style={[styles.color, look.color === color && styles.chosen]} onPress={() => change({ color })}>
                    <View style={[styles.swatch, { backgroundColor: color }]} />
                  </Press>
                ))}
              </View>
              <View style={styles.shapes} accessibilityLabel="Kształt">
                {shapes.map((shape, index) => (
                  <Press key={shape} label={`Kształt ${index + 1}`} selected={look.shape === shape} style={[styles.shape, look.shape === shape && styles.picked]} onPress={() => change({ shape })}>
                    <Face look={{ shape, color: look.color, expression: 'curious' }} size={34} />
                  </Press>
                ))}
              </View>
            </>
          )}
        </View>
        {own && (
          <>
            <Field above label="Imię" value={look.name} maxLength={24} autoComplete="off" placeholder="Np. Iskra" onChangeText={(name) => change({ name })} />
            <Field above label="W czym pomaga" value={look.role} maxLength={40} autoComplete="off" placeholder="Np. Nauka języków" onChangeText={(role) => change({ role })} />
          </>
        )}
        <View style={styles.group}>
          <Label kind="subheadline" muted>Model</Label>
          <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
          {note && <Label kind="footnote" muted>{note}</Label>}
        </View>
        <Switch label="Zawsze dłużej myśl" note="Dokładniejsze odpowiedzi, ale wolniejsze i bardziej obciążają limit" value={think} onChange={setThink} />
        <Field
          above
          multiline
          label={own ? 'Jak ma pracować' : 'Własne wskazówki'}
          maxLength={4000}
          value={notes}
          placeholder={own ? 'Np. Ucz mnie hiszpańskiego. Poprawiaj błędy i tłumacz je po polsku.' : 'Np. Odpowiadaj krócej i zwracaj się do mnie po imieniu.'}
          onChangeText={setNotes}
        />
        {own && <Button kind="quiet" danger label="Usuń agenta" disabled={busy} onPress={askRemove} />}
      </KeyboardAwareScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: side, paddingBottom: 8 },
  title: { flex: 1, textAlign: 'center' },
  gap: { width: round.float.box },
  closed: { alignItems: 'center', gap: 14, padding: 24 },
  center: { textAlign: 'center' },
  content: { gap: 18, paddingTop: 8, paddingHorizontal: 24 },
  look: { alignItems: 'center', gap: 14 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  color: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, borderWidth: 2, borderColor: 'transparent' },
  chosen: { borderColor: colors.ink },
  swatch: { width: 28, height: 28, borderRadius: 14 },
  shapes: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  shape: { width: control.medium, height: control.medium, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderCurve: 'continuous' },
  picked: { backgroundColor: colors.active },
  group: { gap: 6 },
})
