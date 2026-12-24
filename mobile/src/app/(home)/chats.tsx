import { router } from 'expo-router'
import { useState, useSyncExternalStore } from 'react'
import { FlatList } from 'react-native'
import { t } from '../../../../src/i18n'
import { agentOf, useAgents } from '../../../../src/lib/agents'
import { chatsOf, useConversations } from '../../chats'
import { waiting as needsAnswer } from '../../flow'
import { Bar } from '../../ui/Bar'
import { Empty } from '../../ui/Empty'
import { Page, usePageList } from '../../ui/Page'
import { Spinner } from '../../ui/Spinner'
import { Round } from '../../ui/Round'
import { ChatRow } from '../../Rows'
import { SearchField } from '../../ui/SearchField'

/** Chats with all agents, newest first. Search covers their whole content and the agent's name. */
export default function Chats() {
  const agents = useAgents()
  const { mirror, status, chats, loaded, inFlight, filter, askRemove, actionsOf } = useConversations()
  const { runs } = useSyncExternalStore(mirror.subscribe, mirror.read)
  const waiting = runs.some(needsAnswer)
  const [query, setQuery] = useState('')
  const list = usePageList()
  const wanted = query.trim().toLocaleLowerCase()
  const has = (text: string) => text.toLocaleLowerCase().includes(wanted)
  // Someone may have removed the picked agent on another device.
  const agent = filter.agent && agents[filter.agent] ? filter.agent : undefined
  const narrowed = agent !== undefined || filter.unread
  return (
    <Page
      bar={
        <SearchField label={t('Search chats')} value={query} onChange={setQuery}>
          <Bar title={t('Chats')} right={status?.workflows && <Round icon="workflow" marked={waiting} label={t('Workflows')} onPress={() => router.push('/workflows')} />} left={<Round icon="filter" label={t('Filter chats')} marked={narrowed} onPress={() => router.push('/filter')} />} />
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
          wanted ? <Empty icon="search" text={t('No results')} />
          : narrowed ? <Empty icon="filter" text={t('No chats match this filter')} />
          : loaded ? <Empty icon="chats" text={t('No chats')} />
          : <Spinner size="large" label={t('Loading chats…')} />
        }
        renderItem={({ item }) => <ChatRow chat={item} working={inFlight.includes(item.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
    </Page>
  )
}
