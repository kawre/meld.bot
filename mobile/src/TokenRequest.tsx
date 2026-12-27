import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { LIMITS } from '../../core/tokens'
import { fromServer, t } from '../../src/i18n'
import { enterToken } from '../../src/lib/api'
import { askTitle, writeAsk } from '../../src/lib/asks'
import { useTask } from '../../src/lib/useSignIn'
import type { Ask } from '../../src/types'
import { useConversations } from './chats'
import { colors } from './theme'
import { Problem } from './Panel'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'

export function TokenRequest({ ask, onCancel }: { ask: Ask; onCancel(): void }) {
  const { connection, online } = useConversations()
  const [value, setValue] = useState('')
  const { busy, problem, run } = useTask()
  const ready = online && !busy && value.trim() !== ''
  function save() {
    if (!ready) return
    void run(async () => {
      await enterToken(ask.id, value, connection)
      setValue('')
    })
  }
  return (
    <View style={styles.token}>
      <ScrollView style={styles.summary} keyboardShouldPersistTaps="handled">
        <View style={styles.key}>
          <Icon name="token" size={16} color={colors.tint} />
          <Label kind="footnote" style={{ color: colors.tint, flexShrink: 1 }}>{askTitle(ask)}</Label>
        </View>
        <Label kind="headline">{fromServer(ask.title)}</Label>
        <Label kind="footnote" muted>{writeAsk(ask)}</Label>
      </ScrollView>
      <Field code secureTextEntry style={styles.input} label={t('Token')} placeholder={t('Paste the token here')} maxLength={LIMITS.value}
        editable={!busy} value={value} onChangeText={setValue} onSubmitEditing={save} />
      <Problem message={problem} />
      <View style={styles.actions}>
        <Button kind="quiet" size="medium" label={t('Cancel')} disabled={busy} onPress={onCancel} />
        <Button size="medium" label={t('Save in the vault')} disabled={!ready} busy={busy} onPress={save} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  token: { padding: 16, gap: 12, marginBottom: 10, borderRadius: 22, borderCurve: 'continuous', backgroundColor: colors.incoming },
  summary: { maxHeight: 96 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  input: { backgroundColor: colors.canvas, borderWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
})
