import { useEffect, useState } from 'react'
import { Modal, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { describeFile, newestFirst } from '../../src/lib/agentFiles'
import { useAgent } from '../../src/lib/agents'
import { fetchFile } from '../../src/lib/api'
import type { AgentFile } from '../../src/types'
import { useConversations } from './chats'
import { colors } from './theme'
import { Bar } from './ui/Bar'
import { Label } from './ui/Label'
import { Round } from './ui/Round'
import { Row } from './ui/Row'

const MAX_SHOWN = 50_000

/** The files an agent keeps, to look at. Adding, downloading and deleting them is left to the computer and the browser. */
export function AgentFiles({ agent }: { agent: string }) {
  const { files: all } = useConversations()
  const { name } = useAgent(agent)
  const [openId, setOpenId] = useState<string | null>(null)
  const files = all?.[agent]
  const opened = files?.find(({ id }) => id === openId)
  const problem = files === null ? t('These files are damaged and cannot be opened.')
    : !files ? t('The files will show once connected.')
    : files.length === 0 ? t('{name} has no files yet', { name }) : null
  return (
    <View style={styles.root}>
      <Label kind="subheadline" muted>{t('Files')}</Label>
      {problem !== null && <Label kind="footnote" muted>{problem}</Label>}
      <View style={styles.list}>
        {newestFirst(files ?? []).map((file) => (
          <Row key={file.id} icon="file" title={file.name} note={describeFile(file)} onPress={() => setOpenId(file.id)} />
        ))}
      </View>
      <Modal visible={Boolean(opened)} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpenId(null)}>
        {opened && <FileView key={opened.id} agent={agent} file={opened} onClose={() => setOpenId(null)} />}
      </Modal>
    </View>
  )
}

function FileView({ agent, file, onClose }: { agent: string; file: AgentFile; onClose(): void }) {
  const { connection } = useConversations()
  const { top, bottom } = useSafeAreaInsets()
  const [text, setText] = useState('')
  useEffect(() => {
    if (file.kind !== 'text') return setText(t('To see this image, open Meldbot on a computer or in a browser.'))
    let left = false
    fetchFile(agent, file.id, connection)
      .then((response) => response.text())
      .then((all) => left || setText(all.length > MAX_SHOWN ? `${all.slice(0, MAX_SHOWN)}\n\n${t('This is only the beginning. Download the file to see all of it.')}` : all))
      .catch((error: Error) => left || setText(error.message))
    return () => {
      left = true
    }
  }, [agent, file.id, file.kind, file.at, connection])
  return (
    <View style={[styles.view, { paddingTop: top + 8 }]}>
      <Bar title={file.name} left={<Round icon="close" label={t('Close')} onPress={onClose} />} />
      <ScrollView contentContainerStyle={{ padding: side, paddingBottom: bottom + side }}>
        <Label selectable>{text}</Label>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: 6, paddingTop: 12 },
  list: { marginHorizontal: -side },
  view: { flex: 1, backgroundColor: colors.paper },
})
