import { useReducedMotion } from 'react-native-reanimated'
import { File, Paths } from 'expo-file-system'
import { shareAsync } from 'expo-sharing'
import { useEffect, useState } from 'react'
import { Image, Modal, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LIMITS } from '../../core/files'
import { side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { describeFile, newestFirst } from '../../src/lib/agentFiles'
import { useAgent } from '../../src/lib/agents'
import { fetchFile } from '../../src/lib/api'
import type { AgentFile } from '../../src/types'
import { shrink } from './attach'
import { useConversations } from './chats'
import { Action } from './Panel'
import { colors } from './theme'
import { Bar } from './ui/Bar'
import { Label } from './ui/Label'
import { Round } from './ui/Round'
import { Row } from './ui/Row'

const MAX_SHOWN = 50_000

/** Files private to the selected agent, synchronized by the server. */
export function AgentFiles({ agent }: { agent: string }) {
  const still = useReducedMotion()
  const { files: all, online, mirror } = useConversations()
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
      {files && <>
        <Label muted kind="footnote">{t('Only you and {name} can read these files. Other agents cannot.', { name })}</Label>
        <Action label={t('Add a file')} disabled={!online} work={async () => {
          const picked = await File.pickFileAsync({ multipleFiles: true })
          if (picked.canceled) return
          for (const item of picked.result) {
            if (item.size > LIMITS.file && item.type.startsWith('image/')) {
              const image = await shrink(item)
              await mirror.command('file-add', { agent, name: item.name.replace(/\.[^.]*$/, '') + '.jpg', data: image.data.split(',')[1] })
            } else {
              if (item.size > LIMITS.file) throw new Error(t('This file is too large (limit 3 MB).'))
              await mirror.command('file-add', { agent, name: item.name, data: await item.base64() })
            }
          }
        }} />
        {files.length > 1 && <Action danger disabled={!online} label={t('Delete all')} work={() => mirror.command('file-clear', { agent })} />}
      </>}
      <Modal visible={Boolean(opened)} animationType={still ? 'none' : 'slide'} statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpenId(null)}>
        {opened && <FileView key={opened.id + opened.at} agent={agent} file={opened} onClose={() => setOpenId(null)} />}
      </Modal>
    </View>
  )
}

function FileView({ agent, file, onClose }: { agent: string; file: AgentFile; onClose(): void }) {
  const { connection, mirror, online } = useConversations()
  const { top, bottom } = useSafeAreaInsets()
  const [text, setText] = useState(t('Loading…'))
  const [image, show] = useState<string>()
  useEffect(() => {
    let left = false
    const preview = new File(Paths.cache, 'preview-' + Date.now() + '.img')
    fetchFile(agent, file.id, connection)
      .then(async response => {
        if (file.kind === 'text') return response.text()
        const bytes = await response.arrayBuffer()
        if (!left) {
          preview.create()
          preview.writeSync(new Uint8Array(bytes))
          show(preview.uri)
        }
        return ''
      })
      .then((all) => left || setText(all.length > MAX_SHOWN ? `${all.slice(0, MAX_SHOWN)}\n\n${t('This is only the beginning. Download the file to see all of it.')}` : all))
      .catch((error: Error) => left || setText(error.message))
    return () => {
      left = true
      if (preview.exists) preview.delete()
    }
  }, [agent, file.id, file.kind, file.at, connection])
  return (
    <View style={[styles.view, { paddingTop: top + 8 }]}>
      <Bar title={file.name} left={<Round icon="close" label={t('Close')} onPress={onClose} />} />
      <ScrollView contentContainerStyle={{ gap: 16, padding: side, paddingBottom: bottom + side }}>
        <Action label={t('Download')} work={async () => {
          const bytes = await (await fetchFile(agent, file.id, connection)).arrayBuffer()
          const target = new File(Paths.cache, Date.now() + '-' + file.name.replace(/[^\p{L}\p{N} ._-]/gu, '_'))
          target.create()
          try {
            target.writeSync(new Uint8Array(bytes))
            await shareAsync(target.uri, { mimeType: file.type })
          } finally {
            // Android can dismiss the chooser before the receiving app opens the file.
            setTimeout(() => { if (target.exists) target.delete() }, 60_000)
          }
        }} />
        {image && <Image accessibilityLabel={file.name} source={{ uri: image }} resizeMode="contain" style={{ width: '100%', height: 360 }} />}
        <Label selectable>{text}</Label>
        <Action label={t('Delete')} disabled={!online} danger work={async () => {
          await mirror.command('file-remove', { agent, id: file.id })
          onClose()
        }} />
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: 6, paddingTop: 12 },
  list: { marginHorizontal: -side },
  view: { flex: 1, backgroundColor: colors.paper },
})
