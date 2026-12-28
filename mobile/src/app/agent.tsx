import { router, useLocalSearchParams } from 'expo-router'
import { type ReactNode, useState } from 'react'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EDITOR } from '../../../core/flow'
import { control, side } from '../../../src/design/tokens'
import { languages, t } from '../../../src/i18n'
import { agentColors, useAgent, useAgents } from '../../../src/lib/agents'
import { useAccounts } from '../../../src/lib/useAccounts'
import { saveTeam } from '../../../src/lib/api'
import { useAgentDraft } from '../../../src/lib/useAgentDraft'
import { shapes } from '../../../src/skin/bloub/values'
import type { Assignment, Status } from '../../../src/types'
import { AccessMode } from '../AccessMode'
import { chatsOf, useConversations } from '../chats'
import { Skills } from '../Skills'
import { Face } from '../Face'
import { haptics } from '../haptics'
import { ModelPicker } from '../ModelPicker'
import { colors, isIOS } from '../theme'
import { Bar } from '../ui/Bar'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { Field } from '../ui/Field'
import { Label } from '../ui/Label'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { Switch } from '../ui/Switch'
import type { Command } from '../ui/held-types'

const close = () => router.back()

/** The agent sheet, sliding up from the bottom: after tapping the capsule in a chat; without an `id` it creates a new one. */
export default function AgentScreen() {
  const { id, chat } = useLocalSearchParams<{ id?: string; /** The chat it was opened from. */ chat?: string }>()
  const { status } = useConversations()
  const { name } = useAgent(id)
  if (id === EDITOR && status?.editable && status.editor) return <EditorModel status={status} editor={status.editor} chat={chat} />
  const talk = id && id !== EDITOR && <><Talk agent={id} chat={chat} /><AccessMode chat={chat} /></>
  if (status?.editable && (!id || status.agents[id])) return <Editor id={id} status={status}>{talk}</Editor>
  return (
    <View style={styles.root}>
      <Top title={name} />
      <ScrollView contentContainerStyle={styles.closed}>
        {id === EDITOR && chat && <AccessMode chat={chat} />}
        {talk}
        {id !== EDITOR && <Face agent={id} size={112} />}
        <Label muted style={styles.center}>{t('This agent cannot be changed from the phone.')}</Label>
      </ScrollView>
    </View>
  )
}

function EditorModel({ status, editor, chat }: { status: Status; editor: Assignment; chat?: string }) {
  const { connection, setStatus } = useConversations()
  const { accounts } = useAccounts(status, connection)
  const [job, setJob] = useState<Assignment>({ provider: editor.provider, model: editor.model })
  const [seen] = useState(editor.rev)
  const [busy, setBusy] = useState(false)
  const { name } = useAgent(EDITOR)
  async function save() {
    setBusy(true)
    try {
      setStatus(await saveTeam({ [EDITOR]: { ...job, rev: seen } }, connection))
      haptics.finished()
      close()
    } catch (reason) {
      haptics.failed()
      setBusy(false)
      Alert.alert(t('Something went wrong'), (reason as Error).message)
    }
  }
  return (
    <View style={styles.root}>
      <Top title={name} busy={busy} onSave={() => void save()} />
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <View style={styles.group}>
          <Label kind="subheadline" muted>{t('Model')}</Label>
          <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
        </View>
        {chat && <AccessMode chat={chat} />}
      </KeyboardAwareScrollView>
    </View>
  )
}

/** Actions of the chat the sheet was opened from. */
function Talk({ agent, chat }: { agent: string; chat?: string }) {
  const agents = useAgents()
  const { chats, start, actionsOf } = useConversations()
  const current = chats.find(({ id }) => id === chat)
  if (chat && !current) return null
  const actions: Command[] = [
    ...(current ? [{ title: t('New chat'), icon: 'newChat', onPress: () => {
      start(agent)
      close()
    } } as const] : []),
    ...(chatsOf(chats, agents, agent).some(other => other.id !== chat) ? [{ title: t('Previous chats'), icon: 'clock', onPress: () => {
      close()
      router.dismissTo({ pathname: '/history', params: { agent } })
    } } as const] : []),
    // After removal there is nothing left to show, so the chat disappears together with the sheet.
    ...(current ? actionsOf(current, () => router.dismiss(2)) : []),
  ]
  if (actions.length === 0) return null
  return (
    <Card divided>
      {actions.map(({ title, icon, destructive, onPress }) => (
        <Row key={title} size="medium" icon={icon} title={title} danger={destructive} style={styles.action} onPress={onPress} />
      ))}
    </Card>
  )
}

function Top({ title, busy, onSave }: { title: string; busy?: boolean; onSave?: () => void }) {
  const { top } = useSafeAreaInsets()
  return (
    <View style={[styles.bar, { paddingTop: isIOS ? 16 : top + 8 }]}>
      <Bar
        title={title}
        left={<Round icon="close" label={t('Close')} onPress={close} />}
        right={onSave && <Round icon="check" label={t('Save')} disabled={busy} onPress={onSave} />}
      />
    </View>
  )
}

function Editor({ id, status, children }: { /** Missing means a new agent. */ id?: string; status: Status; children?: ReactNode }) {
  const { connection, setStatus } = useConversations()
  const { accounts } = useAccounts(status, connection)
  const { saved, job, setJob, look, change, own, note, ...draft } = useAgentDraft({ agent: id, status, shape: shapes[0], to: connection })
  const [editingSkill, editing] = useState(false)
  const [skills, setSkills] = useState(saved?.skills ?? [])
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
      Alert.alert(t('Something went wrong'), (reason as Error).message)
    }
  }
  function save() {
    if (own && !(look.name.trim() && look.role.trim())) return Alert.alert(t('Missing description'), t("Enter the agent's name and what it helps with."))
    void run(async () => (await draft.save({ think, notes, skills: status.shared ? skills : undefined })).status)
  }
  const askRemove = () =>
    Alert.alert(t('Remove the agent?'), `${look.name}\n\n${t('Its chats will go to Meld Bot.')}`, [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Delete'), style: 'destructive', onPress: () => void run(() => draft.remove(id!)) },
    ])

  return (
    <View style={styles.root}>
      <Top title={id ? look.name || t('Agent') : t('New agent')} busy={busy || editingSkill} onSave={save} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}>
        {children}
        <View style={styles.look}>
          <Face look={{ ...look, expression: 'curious' }} size={112} />
          {own && (
            <>
              <View style={styles.colors} accessibilityLabel={t('Color')}>
                {agentColors.map((color, index) => (
                  <Press key={color} label={t('Color {number}', { number: index + 1 })} selected={look.color === color} style={[styles.color, look.color === color && styles.chosen]} onPress={() => change({ color })}>
                    <View style={[styles.swatch, { backgroundColor: color }]} />
                  </Press>
                ))}
              </View>
              <View style={styles.shapes} accessibilityLabel={t('Shape')}>
                {shapes.map((shape, index) => (
                  <Press key={shape} label={t('Shape {number}', { number: index + 1 })} selected={look.shape === shape} style={[styles.shape, look.shape === shape && styles.picked]} onPress={() => change({ shape })}>
                    <Face look={{ shape, color: look.color, expression: 'curious' }} size={34} />
                  </Press>
                ))}
              </View>
            </>
          )}
        </View>
        {own && (
          <>
            <Field above label={t('Name')} value={look.name} maxLength={24} autoComplete="off" placeholder={t('E.g. Spark')} onChangeText={(name) => change({ name })} />
            <Field above label={t('What it helps with')} value={look.role} maxLength={40} autoComplete="off" placeholder={t('E.g. Learning languages')} onChangeText={(role) => change({ role })} />
          </>
        )}
        <View style={styles.group}>
          <Label kind="subheadline" muted>{t('Model')}</Label>
          <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
          {note && <Label kind="footnote" muted>{note}</Label>}
        </View>
        <Switch label={t('Always think longer')} note={t('More careful replies, but slower and heavier on the limit')} value={think} onChange={setThink} />
        <Field
          above
          multiline
          label={own ? t('How it should work') : t('Custom instructions')}
          maxLength={4000}
          value={notes}
          placeholder={own ? t('E.g. Teach me Spanish. Correct my mistakes and explain them in English.') : t('E.g. Answer more briefly and call me by my first name.')}
          onChangeText={setNotes}
        />
        {status.shared && <Skills editing={editing} common={status.shared.skills} skills={skills} change={setSkills} />}
        {id && own && <Button kind="quiet" danger label={t('Remove agent')} disabled={busy} onPress={askRemove} />}
      </KeyboardAwareScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  bar: { paddingHorizontal: side, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  closed: { alignItems: 'center', gap: 14, padding: side, paddingBottom: 48 },
  center: { textAlign: 'center' },
  content: { gap: 18, paddingTop: 16, paddingHorizontal: side },
  look: { alignItems: 'center', gap: 14 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  color: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderWidth: 2, borderColor: 'transparent' },
  chosen: { borderColor: colors.ink },
  swatch: { width: 28, height: 28, borderRadius: 14 },
  shapes: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  shape: { width: control.medium, height: control.medium, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderCurve: 'continuous' },
  picked: { backgroundColor: colors.active },
  group: { gap: 6 },
  action: { paddingHorizontal: side },
})
