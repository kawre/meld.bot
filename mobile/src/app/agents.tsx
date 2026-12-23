import { router } from 'expo-router'
import { useAgents } from '../../../src/lib/agents'
import { useConversations } from '../chats'
import { Face } from '../Face'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'

/** Arkusz z wyborem agenta do nowej rozmowy. */
export default function Agents() {
  const agents = useAgents()
  const { start } = useConversations()
  return (
    <Sheet title="Nowa rozmowa">
      {Object.entries(agents).map(([id, { name, role }]) => (
        <Row
          key={id}
          lead={<Face agent={id} size={46} />}
          title={name}
          note={role}
          onPress={() => {
            start(id)
            // Z listy otwiera rozmowę, a z rozmowy wraca do niej, już pustej.
            router.dismissTo('/chat')
          }}
        />
      ))}
    </Sheet>
  )
}
