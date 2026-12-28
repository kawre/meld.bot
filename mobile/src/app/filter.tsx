import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { side } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { useAgents } from '../../../src/lib/agents'
import { useConversations } from '../chats'
import { Face } from '../Face'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { Switch } from '../ui/Switch'
import { colors } from '../theme'

/** A sheet with the filter of the "Chats" tab: one agent or all of them, and unread only. */
export default function Filter() {
  const agents = useAgents()
  const { filter, setFilter } = useConversations()
  const selected = filter.agent && agents[filter.agent] ? filter.agent : undefined
  const row = (agent: string | undefined, name: string) => (
    <Row
      key={agent ?? 'everyone'}
      lead={<View style={styles.face}>{agent ? <Face agent={agent} size={46} /> : <Icon name="chats" size={22} color={colors.muted} />}</View>}
      title={name}
      selected={selected === agent}
      onPress={() => {
        setFilter({ ...filter, agent })
        router.back()
      }}
    />
  )
  return (
    <Sheet title={t('Show chats')}>
      <View style={styles.switch}>
        <Switch label={t('Unread only')} value={filter.unread} onChange={(unread) => setFilter({ ...filter, unread })} />
      </View>
      {row(undefined, t('All agents'))}
      {Object.entries(agents).map(([id, { name }]) => row(id, name))}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  switch: { marginHorizontal: side, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  face: { width: 46, alignItems: 'center' },
})
