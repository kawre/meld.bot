import { useState } from 'react'
import { ScrollView, View } from 'react-native'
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
import { Card } from './ui/Card'
import { Field } from './ui/Field'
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
  return <Card>
    <View style={{ padding: 16, gap: 12 }}>
      <ScrollView style={{ maxHeight: 96 }}>
        <Label kind="footnote" muted>{askTitle(ask)}</Label>
        <Label kind="headline">{fromServer(ask.title)}</Label>
        <Label kind="footnote">{writeAsk(ask)}</Label>
      </ScrollView>
      <Field code secureTextEntry style={{ backgroundColor: colors.paper }} label={t('Token')} placeholder={t('Paste the token here')} maxLength={LIMITS.value}
        editable={!busy} value={value} onChangeText={setValue} onSubmitEditing={save} />
      <Problem message={problem} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
        <Button kind="quiet" size="medium" label={t('Cancel')} disabled={busy} onPress={onCancel} />
        <Button size="medium" label={t('Save in the vault')} disabled={!ready} busy={busy} onPress={save} />
      </View>
    </View>
  </Card>
}
