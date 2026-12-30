import { router, useLocalSearchParams } from 'expo-router'
import { type ReactNode, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EDITOR } from '../../../core/flow'
import { MAX_GOAL } from '../../../core/marks.js'
import { side } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { LEAD, useAgent } from '../../../src/lib/agents'
import { saveAgents } from '../../../src/lib/api'
import { markOf } from '../../../src/lib/marks'
import { nameOf, placesFor } from '../../../src/lib/threads'
import { useAccounts } from '../../../src/lib/useAccounts'
import type { Assignment, Chat, Status } from '../../../src/types'
import { AccessMode } from '../AccessMode'
import { BotRows } from '../Bot'
import { useConversations } from '../chats'
import { ChatModel } from '../ChatModel'
import { Face } from '../Face'
import { haptics } from '../haptics'
import { ModelPicker } from '../ModelPicker'
import { colors, isIOS } from '../theme'
import { LookPicker, ThreadIcon } from '../ThreadIcon'
import { ThreadNotes } from '../ThreadNotes'
import { Bar } from '../ui/Bar'
import { Card } from '../ui/Card'
import { Field } from '../ui/Field'
import { Label } from '../ui/Label'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { Switch } from '../ui/Switch'

const close = () => router.back()

/** The sheet of the open chat: what can be done with it, its permissions and the way to Meld Bot's settings. */
export default function TalkScreen() {
  const { chat, editor, look, notes, place } = useLocalSearchParams<{ chat?: string; /** Only the name, look and purpose. */ look?: string; notes?: string; /** Only where it hangs in the tree. */ place?: string; /** Opened beside a board that has its own editor. */ editor?: string }>()
  const { status, chats, main, open, actionsOf } = useConversations()
  const current = chats.find(({ id }) => id === chat)
  if (editor && status?.editable && status.editor) return <EditorModel status={status} editor={status.editor} chat={chat} />
  if (look && current) return <Look chat={current} canKeep={Boolean(status?.notes)} />
  if (place && current) return <Place chat={current} />
  if (notes && current) return <Sheet title={t('Notes: {title}', { title: current.title })}><ThreadNotes chat={current} /></Sheet>
  // After removal there is nothing left to show, so the chat disappears together with the sheet.
  const actions = current ? actionsOf(current, () => router.dismiss(2)) : []
  return (
    <Sheet title={current ? nameOf(current) : t('New thread')}>
      {current?.goal && <Label muted>{current.goal}</Label>}
      {current?.local && <Label muted>{t('Kept only in this thread')}</Label>}
      {actions.length > 0 && (
        <Card divided>
          {current && !current.main && main && <Row size="medium" icon="back" title={t('Main chat')} onPress={() => {
            close()
            open(main.id)
          }} />}
          {actions.map(({ title, icon, destructive, leaves, onPress }) => (
            <Row key={title} size="medium" icon={icon} title={title} danger={destructive} onPress={() => {
              if (leaves) close()
              onPress()
            }} />
          ))}
        </Card>
      )}
      {status && <ChatModel chat={chat} status={status} />}
      <AccessMode chat={chat} />
      {status && (
        <View style={styles.group}>
          <Label kind="subheadline" muted>Meld Bot</Label>
          <BotRows status={status} onOpen={(page) => {
            close()
            router.push({ pathname: '/settings', params: { page } })
          }} />
          <Label kind="footnote" muted>{t('The same in all chats, except where a chat has a model of its own.')}</Label>
        </View>
      )}
    </Sheet>
  )
}

function Look({ chat, canKeep }: { chat: Chat; canKeep: boolean }) {
  const { changeThread } = useConversations()
  const [title, setTitle] = useState(chat.title)
  const [goal, setGoal] = useState(chat.goal ?? '')
  const [local, setLocal] = useState(Boolean(chat.local))
  const [mark, setMark] = useState(() => markOf(chat))
  function save() {
    const name = title.trim()
    changeThread(chat.id, { ...(name && name !== chat.title && { title: name }), ...mark, goal: goal.trim(), ...(local !== Boolean(chat.local) && { local }) })
    close()
  }
  return (
    <Sheet title={t('Thread')} onSave={save}>
      <View style={styles.look}><ThreadIcon look={mark} size={76} /></View>
      <Field above label={t('Name of the thread')} maxLength={80} value={title} onChangeText={setTitle} />
      <Field above multiline label={t('Purpose')} maxLength={MAX_GOAL} value={goal} onChangeText={setGoal} placeholder={t('What this thread is for and what to keep to in it. Meld Bot has it in mind with every message.')} />
      <LookPicker {...mark} onChange={(change) => setMark({ ...mark, ...change })} />
      {canKeep && <Switch label={t('Keep only in this thread')} note={t('Nothing from here goes to the shared memory, and other chats cannot look inside. What is already remembered stays.')} value={local} onChange={setLocal} />}
    </Sheet>
  )
}

/** Where a thread hangs in the tree. It takes along everything under it. */
function Place({ chat }: { chat: Chat }) {
  const { chats, nest } = useConversations()
  const places = placesFor(chats, chat.id)
  const now = chats.some(({ id, main }) => id === chat.parent && !main) ? chat.parent : undefined
  const pick = (under?: string) => {
    if (under !== now) nest(chat.id, under)
    close()
  }
  return (
    <Sheet title={t('Move "{title}" under', { title: chat.title })}>
      <Card>
        <Row lead={<Face agent={LEAD} size={32} variant="flat" />} title="Meld Bot" note={t('On the first level')} selected={!now} onPress={() => pick()} />
        {places.map(({ chat: place, depth }) => (
          <Row key={place.id} size="medium" lead={<View style={{ marginLeft: Math.min(depth, 6) * 16 }}><ThreadIcon look={place} size={32} /></View>} title={place.title} selected={place.id === now} onPress={() => pick(place.id)} />
        ))}
      </Card>
    </Sheet>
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
      setStatus(await saveAgents({ [EDITOR]: { ...job, rev: seen } }, connection))
      haptics.finished()
      close()
    } catch (reason) {
      haptics.failed()
      setBusy(false)
      Alert.alert(t('Something went wrong'), (reason as Error).message)
    }
  }
  return (
    <Sheet title={name} busy={busy} onSave={() => void save()}>
      <View style={styles.group}>
        <Label kind="subheadline" muted>{t('Model')}</Label>
        <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
      </View>
      {chat && <AccessMode chat={chat} />}
    </Sheet>
  )
}

function Sheet({ title, busy, onSave, children }: { title: string; busy?: boolean; onSave?(): void; children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets()
  return (
    <View style={styles.root}>
      <View style={[styles.bar, { paddingTop: isIOS ? 16 : top + 8 }]}>
        <Bar
          title={title}
          left={<Round icon="close" label={t('Close')} onPress={close} />}
          right={onSave && <Round icon="check" label={t('Save')} disabled={busy} onPress={onSave} />}
        />
      </View>
      <KeyboardAwareScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}>{children}</KeyboardAwareScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  bar: { paddingHorizontal: side, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  content: { gap: 18, paddingTop: 16, paddingHorizontal: side },
  group: { gap: 6 },
  look: { alignItems: 'center' },
})
