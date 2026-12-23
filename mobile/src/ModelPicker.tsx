import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { radius, side } from '../../src/design/tokens'
import { modelsOf } from '../../src/lib/models'
import type { Account } from '../../src/lib/useAccounts'
import type { Assignment, Status } from '../../src/types'
import { colors } from './theme'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Row } from './ui/Row'

type Props = { status: Status; accounts: Account[]; value: Assignment; onChange(value: Assignment): void }

/** Modele ze wszystkich działających kont na jednej liście, jak na komputerze. */
export function ModelPicker({ status, accounts, value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const { groups, model, name, provider } = modelsOf(status, accounts, value)
  return (
    <View style={styles.box}>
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
      {open && groups.length === 0 && <Label kind="subheadline" muted style={styles.provider}>Najpierw podłącz konto w ustawieniach serwera na komputerze.</Label>}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: colors.raised },
  row: { paddingHorizontal: side },
  provider: { paddingHorizontal: side, paddingTop: 10, paddingBottom: 6 },
})
