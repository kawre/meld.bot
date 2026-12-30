import { useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { side } from '../../src/design/tokens'
import { fromServer, t } from '../../src/i18n'
import { jobIn } from '../../src/lib/models'
import { useAccounts } from '../../src/lib/useAccounts'
import { nameOfEffort } from '../../src/lib/useEffort'
import type { ChatJob, Status } from '../../src/types'
import { useConversations } from './chats'
import { ModelPicker } from './ModelPicker'
import { colors } from './theme'
import { Card } from './ui/Card'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Row } from './ui/Row'

export function ChatModel({ chat, status }: { chat?: string; status: Status }) {
  const { active, chats, job: fresh, setJob, canSetJob, mirror, connection } = useConversations()
  const { accounts } = useAccounts(status, connection)
  const [open, setOpen] = useState(false)
  const { job, own } = jobIn(status, chat ? chats.find(({ id }) => id === chat)?.job : fresh)
  if (!canSetJob || !job || (!chat && active)) return null
  const apply = (next: ChatJob | null) => {
    if (!chat) return setJob(next)
    mirror.pickModel(chat, next).catch((error: Error) => Alert.alert(t('Something went wrong'), fromServer(error.message)))
  }
  const field = status.providers.find(({ id }) => id === own?.provider)?.fields.find(({ name }) => name === 'effort')
  const effort = own?.effort ?? field?.value ?? ''
  return (
    <View style={styles.root}>
      <Label kind="subheadline" muted>{t('Model in this chat')}</Label>
      <ModelPicker
        status={status}
        accounts={accounts}
        value={{ provider: job.provider, model: job.model }}
        onChange={({ provider, model }) => apply({ provider, model, ...(own?.effort && { effort: own.effort }) })}
        chat={{ common: status.agents.meldbot, own: Boolean(own), onReset: () => apply(null) }}
      />
      {own && field?.options && (
        <Card>
          <Row
            size="medium"
            title={t('Effort')}
            label={`${t('Effort')}: ${nameOfEffort(effort)}`}
            expanded={open}
            style={styles.row}
            trail={<><Label muted>{nameOfEffort(effort)}</Label><Icon name="chevronDown" size={14} color={colors.muted} /></>}
            onPress={() => setOpen(!open)}
          />
          {open && field.options.map((value) => (
            <Row key={value} size="medium" title={nameOfEffort(value)} selected={value === effort} style={styles.row} onPress={() => {
              apply({ ...own, effort: value })
              setOpen(false)
            }} />
          ))}
        </Card>
      )}
      <Label kind="footnote" muted>{t('Applies from the next reply. The chat and the memory stay.')}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', gap: 6 },
  row: { paddingHorizontal: side },
})
