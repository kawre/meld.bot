import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { side } from '../../../src/design/tokens'
import { useAgents } from '../../../src/lib/agents'
import { useConversations } from '../chats'
import { Face } from '../Face'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { Switch } from '../ui/Switch'
import { colors } from '../theme'

/** Arkusz z filtrem zakładki „Rozmowy”: jeden agent albo wszyscy i same nieprzeczytane. */
export default function Filter() {
  const agents = useAgents()
  const { filter, setFilter } = useConversations()
  const row = (agent: string | undefined, name: string) => (
    <Row
      key={agent ?? 'wszyscy'}
      lead={<View style={styles.face}>{agent ? <Face agent={agent} size={46} /> : <Icon name="chats" size={22} color={colors.muted} />}</View>}
      title={name}
      selected={filter.agent === agent}
      onPress={() => {
        setFilter({ ...filter, agent })
        router.back()
      }}
    />
  )
  return (
    <Sheet title="Pokaż rozmowy">
      <View style={styles.switch}>
        <Switch label="Tylko nieprzeczytane" value={filter.unread} onChange={(unread) => setFilter({ ...filter, unread })} />
      </View>
      {row(undefined, 'Wszyscy agenci')}
      {Object.entries(agents).map(([id, { name }]) => row(id, name))}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  switch: { paddingHorizontal: side + 4 },
  face: { width: 46, alignItems: 'center' },
})
