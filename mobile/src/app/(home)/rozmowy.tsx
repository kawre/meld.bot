import { useState } from 'react'
import { FlatList } from 'react-native'
import { agentOf, useAgents } from '../../../../src/lib/agents'
import { useConversations } from '../../chats'
import { Empty } from '../../Empty'
import { Page, usePageList } from '../../Page'
import { ChatRow } from '../../Rows'
import { SearchField } from '../../SearchField'

/** Rozmowy ze wszystkimi agentami, od najnowszej. Szukanie obejmuje całą ich treść i imię agenta. */
export default function Chats() {
  const agents = useAgents()
  const { chats, inFlight, askRemove, actionsOf } = useConversations()
  const [query, setQuery] = useState('')
  const any = chats.length > 0
  const list = usePageList(any)
  const wanted = query.trim().toLocaleLowerCase('pl')
  const has = (text: string) => text.toLocaleLowerCase('pl').includes(wanted)
  return (
    <Page floating={any && <SearchField label="Szukaj rozmów" value={query} onChange={setQuery} />}>
      <FlatList
        {...list}
        data={chats
          .filter(({ title, agent, messages }) => !wanted || has(title) || has(agentOf(agents, agent).name) || messages.some(({ text }) => has(text)))
          .sort((a, b) => b.updatedAt - a.updatedAt)}
        keyExtractor={({ id }) => id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={wanted ? <Empty icon="search" text="Brak wyników" /> : <Empty icon="chats" text="Brak rozmów" />}
        renderItem={({ item }) => <ChatRow chat={item} working={inFlight.includes(item.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
    </Page>
  )
}
