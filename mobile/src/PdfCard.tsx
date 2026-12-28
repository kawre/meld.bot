import { File, Paths } from 'expo-file-system'
import { shareAsync } from 'expo-sharing'
import { useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import { control } from '../../src/design/tokens'
import { getPdf } from '../../src/lib/api'
import { aboutPdf, isLocked, isUnread, type Locked } from '../../src/lib/pdf'
import type { Attachment } from '../../src/types'
import { session } from './connection'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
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

type Props = { file: Attachment; height?: number; removable: boolean }

/** The height of a card with a password field. */
export const LOCKED = 116

/** A PDF in a message or in the message field; a tap opens the original. */
export function PdfCard(props: Props) {
  return isLocked(props.file) ? <LockedCard file={props.file} /> : <Card {...props} />
}

/** The password is only here until it is used, and the card then goes back to reading. */
function LockedCard({ file: { name, problem, unlock } }: { file: Locked }) {
  const [password, setPassword] = useState('')
  const submit = () => {
    if (password) unlock(password)
  }
  return (
    <View style={styles.locked}>
      <View style={[styles.head, styles.removable]}>
        <View style={styles.lead}><Icon name="file" size={18} color={colors.muted} /></View>
        <View style={styles.text}>
          <Label kind="subheadline" numberOfLines={1} ellipsizeMode="middle">{name}</Label>
          <Label kind="footnote" muted={!problem} numberOfLines={1} style={problem && styles.problem} accessibilityRole={problem ? 'alert' : undefined}>{problem ?? t('This PDF needs a password')}</Label>
        </View>
      </View>
      <View style={styles.head}>
        <Field code secureTextEntry label={t('Password for {name}', { name })} placeholder={t('Password')} autoFocus={problem !== undefined} value={password} onChangeText={setPassword} onSubmitEditing={submit} style={styles.password} />
        <Button size="medium" label={t('Unlock')} disabled={!password} onPress={submit} />
      </View>
    </View>
  )
}

function Card({ file, height, removable }: Props) {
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
        <Label kind="subheadline" numberOfLines={1} ellipsizeMode="middle">{file.name}</Label>
        <Label kind="footnote" muted numberOfLines={1}>{about}</Label>
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, maxWidth: 260, paddingHorizontal: 14, borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.pressed },
  /** Room for the button in the corner. */
  removable: { paddingRight: 44 },
  locked: { height: LOCKED, width: 300, justifyContent: 'space-between', padding: 10, borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.pressed },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  password: { flex: 1, alignSelf: 'auto', minHeight: control.medium },
  problem: { color: colors.danger },
  lead: { width: 22, alignItems: 'center' },
  text: { flexShrink: 1 },
})
