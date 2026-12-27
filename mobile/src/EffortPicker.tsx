import { BottomSheet, RNHostView } from '@expo/ui'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import { nameOfEffort, useEffort } from '../../src/lib/useEffort'
import { useConversations } from './chats'
import { Problem } from './Panel'
import { colors } from './theme'
import { Card } from './ui/Card'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { Round } from './ui/Round'
import { Row } from './ui/Row'

export function EffortPicker({ providerId, think }: { providerId: string; think: boolean }) {
  const { status, connection, setStatus, online } = useConversations()
  const provider = status?.providers.find(({ id }) => id === providerId)
  const { field, busy, problem, pick } = useEffort(provider, status?.rev, setStatus, connection)
  const [shown, show] = useState(false)
  if (!provider || !field?.options) return null
  const title = `${t('Effort')} · ${provider.label}`
  const name = nameOfEffort(think ? 'high' : field.value)
  const close = () => show(false)
  const editable = Boolean(status?.editable)
  return <>
    <Press style={styles.trigger} label={`${title}: ${name}`} disabled={!online || !editable} onPress={() => show(true)}>
      <Label kind="footnote" muted>{t('Effort')}</Label>
      <Label kind="footnote" style={styles.value}>{name}</Label>
      {editable && <Icon name="chevronDown" size={11} color={colors.muted} />}
    </Press>
    <BottomSheet isPresented={shown && editable} onDismiss={close} snapPoints={['half', 'full']} containerColor={colors.paper} contentPadding={0}>
      <RNHostView>
        <View style={styles.root}>
          <View style={styles.header}>
            <Label kind="headline" accessibilityRole="header" style={styles.title}>{title}</Label>
            <Round icon="close" kind="soft" label={t('Close')} onPress={close} />
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Card>
              {field.options.map((value, index) => <Row size="medium" separated={index > 0} key={value} title={nameOfEffort(value)} selected={field.value === value}
                disabled={busy || !online} onPress={async () => { if (await pick(value)) close() }} />)}
            </Card>
            <Label kind="footnote" muted style={styles.note}>{t('Longer thinking always uses high effort')}</Label>
            <Problem message={problem} />
          </ScrollView>
        </View>
      </RNHostView>
    </BottomSheet>
  </>
}

const styles = StyleSheet.create({
  trigger: { minHeight: 44, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12 },
  value: { flexShrink: 1, fontWeight: '600' },
  root: { flex: 1, backgroundColor: colors.paper },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 12 },
  title: { flex: 1, textAlign: 'center', paddingLeft: 36 },
  content: { paddingHorizontal: 20, gap: 10, paddingBottom: 32 },
  note: { marginHorizontal: 14 },
})
