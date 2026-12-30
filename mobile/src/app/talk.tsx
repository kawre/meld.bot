import { router, useLocalSearchParams } from 'expo-router'
import { type ReactNode, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EDITOR } from '../../../core/flow'
import { side } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { useAgent } from '../../../src/lib/agents'
import { saveAgents } from '../../../src/lib/api'
import { nameOf } from '../../../src/lib/threads'
import { useAccounts } from '../../../src/lib/useAccounts'
import type { Assignment, Status } from '../../../src/types'
import { AccessMode } from '../AccessMode'
import { BotRows } from '../Bot'
import { useConversations } from '../chats'
import { haptics } from '../haptics'
import { ModelPicker } from '../ModelPicker'
import { colors, isIOS } from '../theme'
import { Bar } from '../ui/Bar'
import { Card } from '../ui/Card'
import { Label } from '../ui/Label'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'

const close = () => router.back()

/** The sheet of the open chat: what can be done with it, its permissions and the way to Meld Bot's settings. */
export default function TalkScreen() {
  const { chat, editor } = useLocalSearchParams<{ chat?: string; /** Opened beside a board that has its own editor. */ editor?: string }>()
  const { status, chats, actionsOf } = useConversations()
  const current = chats.find(({ id }) => id === chat)
  if (editor && status?.editable && status.editor) return <EditorModel status={status} editor={status.editor} chat={chat} />
  // After removal there is nothing left to show, so the chat disappears together with the sheet.
  const actions = current ? actionsOf(current, () => router.dismiss(2)) : []
  return (
    <Sheet title={current ? nameOf(current) : t('New thread')}>
      {actions.length > 0 && (
        <Card divided>
          {actions.map(({ title, icon, destructive, leaves, onPress }) => (
            <Row key={title} size="medium" icon={icon} title={title} danger={destructive} onPress={() => {
              if (leaves) close()
              onPress()
            }} />
          ))}
        </Card>
      )}
      <AccessMode chat={chat} />
      {status && (
        <View style={styles.group}>
          <Label kind="subheadline" muted>Meld Bot</Label>
          <BotRows status={status} onOpen={(page) => {
            close()
            router.push({ pathname: '/settings', params: { page } })
          }} />
          <Label kind="footnote" muted>{t('The same in the main chat and in all threads.')}</Label>
        </View>
      )}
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
})
