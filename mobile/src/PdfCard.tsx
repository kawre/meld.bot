import { File, Paths } from 'expo-file-system'
import { shareAsync } from 'expo-sharing'
import { useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import { getPdf } from '../../src/lib/api'
import { aboutPdf, isUnread } from '../../src/lib/pdf'
import type { Attachment } from '../../src/types'
import { session } from './connection'
import { colors } from './theme'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { Spinner } from './ui/Spinner'

/** The system sheet offers the apps that can show or save the file. */
async function open({ name, data }: Attachment) {
  const bytes = await getPdf(data, session.read()?.connection)
  // The name comes from another device, so it must not choose a folder.
  const safe = name.replace(/\.pdf$/i, '').replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(0, 80)
  const file = new File(Paths.cache, `${safe}.pdf`)
  if (file.exists) file.delete()
  file.create()
  file.write(new Uint8Array(bytes))
  await shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' })
}

/** A PDF in a message or in the message field; a tap opens the original. */
export function PdfCard({ file, height, removable }: { file: Attachment; height?: number; removable: boolean }) {
  const [opening, setOpening] = useState(false)
  const reading = isUnread(file)
  const about = reading ? t('Reading…') : aboutPdf(file)
  function show() {
    setOpening(true)
    open(file).catch(({ message }: Error) => Alert.alert(t('The file was not opened'), message)).finally(() => setOpening(false))
  }
  return (
    <Press label={`${file.name}, ${about}`} disabled={opening} busy={reading || opening} style={[styles.card, { height }, removable && styles.removable]} onPress={reading ? undefined : show}>
      <View style={styles.lead}>{reading || opening ? <Spinner /> : <Icon name="file" size={18} color={colors.muted} />}</View>
      <View style={styles.text}>
        <Label kind="subheadline" numberOfLines={1}>{file.name}</Label>
        <Label kind="footnote" muted numberOfLines={1}>{about}</Label>
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, maxWidth: 260, paddingHorizontal: 14, borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.pressed },
  /** Room for the button in the corner. */
  removable: { paddingRight: 34 },
  lead: { width: 22, alignItems: 'center' },
  text: { flexShrink: 1 },
})
