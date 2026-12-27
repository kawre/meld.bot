import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '../../src/i18n'
import { nameOfEffort, useEffort } from '../../src/lib/useEffort'
import { useConversations } from './chats'
import { Problem } from './Panel'
import { Icon } from './ui/Icon'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Label } from './ui/Label'
import { Overlay } from './ui/Overlay'
import { Row } from './ui/Row'

export function EffortPicker({ providerId, think }: { providerId: string; think: boolean }) {
  const { status, connection, setStatus, online } = useConversations()
  const provider = status?.providers.find(({ id }) => id === providerId)
  const { field, busy, problem, pick } = useEffort(provider, status?.rev, setStatus, connection)
  const { bottom, top } = useSafeAreaInsets()
  const [shown, show] = useState(false)
  if (!provider || !field?.options) return null
  const title = `${t('Effort')} · ${provider.label}`
  const name = nameOfEffort(think ? 'high' : field.value)
  return <>
    <Button kind="quiet" size="medium" style={{ alignSelf: 'center' }} trail={<Icon name="chevronDown" size={13} color={colors.muted} />} label={`${t('Effort')} · ${name}`} about={`${title}: ${name}`}
      disabled={!online || !status?.editable} onPress={() => show(true)} />
    {shown && status?.editable && <Overlay style={{ justifyContent: 'flex-end', paddingHorizontal: 12, paddingTop: top + 16, paddingBottom: Math.max(bottom, 12) }} onClose={() => show(false)}>
      <View style={{ flexShrink: 1, borderRadius: 26, overflow: 'hidden', backgroundColor: colors.raised }}>
        <ScrollView alwaysBounceVertical={false}>
          <View style={{ padding: 20, gap: 6 }}>
            <Label accessibilityRole="header" kind="headline">{title}</Label>
            <Label kind="footnote" muted>{t('Longer thinking always uses high effort')}</Label>
            <Problem message={problem} />
          </View>
          {field.options.map((value, index) => <Row size="medium" separated={index > 0} key={value} title={nameOfEffort(value)} selected={field.value === value}
            disabled={busy || !online} onPress={async () => { if (await pick(value)) show(false) }} />)}
        </ScrollView>
        <Button kind="quiet" label={t('Close')} onPress={() => show(false)} />
      </View>
    </Overlay>}
  </>
}
