import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { t } from '../../src/i18n'
import type { Provider } from '../../src/types'
import { nameOfEffort, useEffort } from '../../src/lib/useEffort'
import { useConversations } from './chats'
import { Problem } from './Panel'
import { Icon } from './ui/Icon'
import { colors } from './theme'
import { Card } from './ui/Card'
import { Label } from './ui/Label'
import { Overlay } from './ui/Overlay'
import { Row } from './ui/Row'

export function EffortPicker({ provider, saved }: { provider: Provider; saved(rev: number): void }) {
  const { status, connection, setStatus, online } = useConversations()
  const { field, busy, problem, pick } = useEffort(provider, status?.rev, next => {
    setStatus(next)
    saved(next.rev)
  }, connection)
  const [shown, show] = useState(false)
  if (!status?.editable || !field?.options) return null
  const title = `${t('Effort')} · ${provider.label}`
  const name = nameOfEffort(field.value)
  return <>
    <Card>
      <Row size="medium" title={t('Effort')} label={`${title}: ${name}`} trail={<><Label muted>{name}</Label><Icon name="chevronDown" size={14} color={colors.muted} /></>}
        disabled={!online || busy} onPress={() => show(true)} />
    </Card>
    {shown && <Overlay style={{ justifyContent: 'center', padding: 24 }} onClose={() => show(false)}>
      <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
        <Card divided>
          <View style={{ padding: 16, gap: 6 }}>
            <Label kind="headline" accessibilityRole="header">{title}</Label>
            <Label kind="footnote" muted>{t('Everything here applies to all devices connected to this server.')}</Label>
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
