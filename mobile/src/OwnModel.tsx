import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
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

export function OwnModel({ status, chosen, title, note, apply }: { status: Status; chosen?: ChatJob; title: string; note: string; apply(job: ChatJob | null): void }) {
  const { connection } = useConversations()
  const { accounts } = useAccounts(status, connection)
  const [open, setOpen] = useState(false)
  const { job, own } = jobIn(status, chosen)
  if (!job) return null
  const field = status.providers.find(({ id }) => id === own?.provider)?.fields.find(({ name }) => name === 'effort')
  const effort = own?.effort ?? field?.value ?? ''
  return (
    <View style={styles.root}>
      <Label kind="subheadline" muted>{title}</Label>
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
      <Label kind="footnote" muted>{note}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', gap: 6 },
  row: { paddingHorizontal: side },
})
