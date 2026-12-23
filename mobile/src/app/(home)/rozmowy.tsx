import { router } from 'expo-router'
import { useState } from 'react'
import { FlatList } from 'react-native'
import { agentOf, useAgents } from '../../../../src/lib/agents'
import { chatsOf, useConversations } from '../../chats'
import { Bar } from '../../ui/Bar'
import { Empty } from '../../ui/Empty'
import { Page, usePageList } from '../../ui/Page'
import { Round } from '../../ui/Round'
import { ChatRow } from '../../Rows'
import { SearchField } from '../../ui/SearchField'

/** Rozmowy ze wszystkimi agentami, od najnowszej. Szukanie obejmuje całą ich treść i imię agenta. */
export default function Chats() {
  const agents = useAgents()
  const { chats, inFlight, filter, askRemove, actionsOf } = useConversations()
  const [query, setQuery] = useState('')
  const list = usePageList()
  const wanted = query.trim().toLocaleLowerCase('pl')
  const has = (text: string) => text.toLocaleLowerCase('pl').includes(wanted)
  // Wybranego agenta mógł ktoś usunąć na innym urządzeniu.
  const agent = filter.agent && agents[filter.agent] ? filter.agent : undefined
  const narrowed = agent !== undefined || filter.unread
  return (
    <Page
      bar={
        <SearchField label="Szukaj rozmów" value={query} onChange={setQuery}>
          <Bar title="Rozmowy" left={<Round icon="filter" label="Filtruj rozmowy" marked={narrowed} onPress={() => router.push('/filter')} />} />
        </SearchField>
      }
    >
      <FlatList
        {...list}
        data={(agent ? chatsOf(chats, agents, agent) : chats)
          .filter(({ unread }) => unread || !filter.unread)
          .filter(({ title, agent, messages }) => !wanted || has(title) || has(agentOf(agents, agent).name) || messages.some(({ text }) => has(text)))
          .sort((a, b) => b.updatedAt - a.updatedAt)}
        keyExtractor={({ id }) => id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          wanted ? <Empty icon="search" text="Brak wyników" />
          : narrowed ? <Empty icon="filter" text="Brak rozmów dla tego filtra" />
          : <Empty icon="chats" text="Brak rozmów" />
        }
        renderItem={({ item }) => <ChatRow chat={item} working={inFlight.includes(item.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
    </Page>
  )
}
