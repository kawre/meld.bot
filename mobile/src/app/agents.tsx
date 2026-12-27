import { router, useLocalSearchParams } from 'expo-router'
import { t } from '../../../src/i18n'
import { useAgents } from '../../../src/lib/agents'
import { useConversations } from '../chats'
import { Portrait } from '../Face'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'

/** A sheet for picking the agent of a new chat. */
export default function Agents() {
  const { workflow } = useLocalSearchParams<{ workflow?: string }>()
  const agents = useAgents()
  const { start } = useConversations()
  return (
    <Sheet title={t(workflow ? 'Chat beside the board' : 'New chat')}>
      {Object.entries(agents).map(([id, { name, role }]) => (
        <Row
          key={id}
          lead={<Portrait agent={id} size={46} />}
          title={name}
          note={role}
          onPress={() => {
            if (workflow) return router.dismissTo({ pathname: '/chat', params: { workflow, builder: id } })
            start(id)
            // From the list it opens the chat; from a chat it returns to it, now empty.
            router.dismissTo('/chat')
          }}
        />
      ))}
    </Sheet>
  )
}
