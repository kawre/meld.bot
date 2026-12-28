import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { t } from '../../src/i18n'
import { nameOfEffort, useEffort } from '../../src/lib/useEffort'
import { useConversations } from './chats'
import { Problem } from './Panel'
import { Icon } from './ui/Icon'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { Label } from './ui/Label'
import { Overlay } from './ui/Overlay'
import { Row } from './ui/Row'

export function EffortPicker({ providerId, think }: { providerId: string; think: boolean }) {
  const { status, connection, setStatus, online } = useConversations()
  const provider = status?.providers.find(({ id }) => id === providerId)
  const { field, busy, problem, pick } = useEffort(provider, status?.rev, setStatus, connection)
  const [shown, show] = useState(false)
  if (!provider || !field?.options) return null
  const title = `${t('Effort')} · ${provider.label}`
  const name = nameOfEffort(think ? 'high' : field.value)
  return <>
    <Button kind="quiet" size="medium" style={{ alignSelf: 'center' }} trail={<Icon name="chevronDown" size={13} color={colors.muted} />} label={`${t('Effort')} · ${name}`} about={`${title}: ${name}`}
      disabled={!online || !status?.editable} onPress={() => show(true)} />
    {shown && status?.editable && <Overlay style={{ justifyContent: 'center', padding: 24 }} onClose={() => show(false)}>
      <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
        <Card divided>
          <View style={{ padding: 16, gap: 6 }}>
            <Label kind="headline" accessibilityRole="header">{title}</Label>
            <Label kind="footnote" muted>{t('Longer thinking always uses high effort')}</Label>
            <Problem message={problem} />
          </View>
          {field.options.map(value => <Row key={value} size="medium" title={nameOfEffort(value)} selected={field.value === value}
            disabled={busy || !online} onPress={async () => { if (await pick(value)) show(false) }} />)}
        </Card>
      </ScrollView>
    </Overlay>}
  </>
}
