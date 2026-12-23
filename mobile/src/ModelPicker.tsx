import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { modelsOf } from '../../src/lib/models'
import type { Account } from '../../src/lib/useAccounts'
import type { Assignment, Status } from '../../src/types'
import { colors } from './theme'
import { Card } from './ui/Card'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Row } from './ui/Row'
import { Spinner } from './ui/Spinner'

type Props = { status: Status; accounts: Account[]; value: Assignment; onChange(value: Assignment): void }

/** Models from all working accounts in one list, as on the computer. */
export function ModelPicker({ status, accounts, value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const { groups, model, name, provider } = modelsOf(status, accounts, value)
  const loading = accounts.some(({ details, error }) => !details && !error)
  return (
    <Card>
      <Row
        label={`Model: ${name}`}
        expanded={open}
        title={name}
        note={provider}
        style={styles.row}
        trail={<Icon name="chevronDown" size={16} color={colors.muted} />}
        onPress={() => setOpen(!open)}
      />
      {open && groups.map(({ provider, models }) => (
        <View key={provider.id}>
          <Label kind="footnote" muted style={styles.provider}>{provider.label}</Label>
          {models.map((item) => (
            <Row
              key={item.value}
              size="medium"
              title={item.name}
              selected={provider.id === value.provider && item.value === model}
              style={styles.row}
              onPress={() => {
                onChange({ provider: provider.id, model: item.value })
                setOpen(false)
              }}
            />
          ))}
        </View>
      ))}
      {open && loading && <View style={styles.provider}><Spinner label={t('Checking…')} /></View>}
      {open && groups.length === 0 && !loading && <Label kind="subheadline" muted style={styles.provider}>{t('Connect an account in the server settings on your computer first.')}</Label>}
    </Card>
  )
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: side },
  provider: { paddingHorizontal: side, paddingTop: 10, paddingBottom: 6 },
})
