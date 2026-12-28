import { router } from 'expo-router'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import { side } from '../../../../src/design/tokens'
import { t } from '../../../../src/i18n'
import type { Chat } from '../../../../src/types'
import { agentOf, useAgents } from '../../../../src/lib/agents'
import { chatsOf, useConversations } from '../../chats'
import { waiting as needsAnswer } from '../../flow'
import { Button } from '../../ui/Button'
import { Bar } from '../../ui/Bar'
import { Empty } from '../../ui/Empty'
import { Page, usePageList } from '../../ui/Page'
import { Spinner } from '../../ui/Spinner'
import { Round } from '../../ui/Round'
import { ChatRow, ChatDivider } from '../../Rows'
import { searchPreview } from '../../summary'
import { SearchField } from '../../ui/SearchField'

/** Chats with all agents, newest first. Search covers their whole content and the agent's name. */
export default function Chats() {
  const agents = useAgents()
  const { mirror, status, chats, loaded, inFlight, filter, setFilter, askRemove, actionsOf } = useConversations()
  const { runs } = useSyncExternalStore(mirror.subscribe, mirror.read)
  const waiting = runs.some(needsAnswer)
  const [query, setQuery] = useState('')
  const list = usePageList()
  const wanted = query.trim().toLocaleLowerCase()
  // Someone may have removed the picked agent on another device.
  const agent = filter.agent && agents[filter.agent] ? filter.agent : undefined
  const narrowed = agent !== undefined || filter.unread
  const results = useMemo(() => {
    const has = (text: string) => text.toLocaleLowerCase().includes(wanted)
    const all = agent ? chatsOf(chats, agents, agent) : chats
    return all.flatMap<{ chat: Chat; match?: string }>(chat => {
      if (filter.unread && !chat.unread) return []
      if (!wanted || has(chat.title) || has(agentOf(agents, chat.agent).name)) return [{ chat }]
      const match = searchPreview(chat, wanted)
      return match === undefined ? [] : [{ chat, match }]
    }).sort((a, b) => b.chat.updatedAt - a.chat.updatedAt)
  }, [agent, agents, chats, filter.unread, wanted])
  return (
    <Page
      bar={
        <SearchField label={t('Search chats')} value={query} onChange={setQuery}>
          <Bar
            title={t('Chats')}
            left={<View style={styles.tools}>
              <Round icon="filter" label={t('Filter chats')} marked={narrowed} onPress={() => router.push('/filter')} />
              {status?.workflows && <Round icon="workflow" marked={waiting} label={t('Workflows')} onPress={() => router.push('/workflows')} />}
            </View>}
            reserveSearch
            right={<Round icon="newChat" label={t('New chat')} onPress={() => router.push('/agents')} />}
          />
        </SearchField>
      }
    >
      <FlatList
        {...list}
        data={results}
        keyExtractor={({ chat }) => chat.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={ChatDivider}
        ListHeaderComponent={narrowed ? (
          <View style={styles.filter}>
            {agent && <Button kind="raised" size="medium" icon="close" label={agents[agent].name} about={`${t('Close')}: ${agents[agent].name}`} onPress={() => setFilter({ unread: filter.unread })} />}
            {filter.unread && <Button kind="raised" size="medium" icon="close" label={t('Unread only')} about={`${t('Close')}: ${t('Unread only')}`} onPress={() => setFilter({ agent, unread: false })} />}
          </View>
        ) : undefined}
        ListEmptyComponent={
          !loaded ? <Spinner caption size="large" label={t('Loading chats…')} />
          : wanted ? <Empty icon="search" text={t('No results')} />
          : narrowed ? <Empty icon="filter" text={t('No chats match this filter')} />
          : <Empty icon="chats" text={t('No chats')} />
        }
        renderItem={({ item: { chat, match } }) => <ChatRow chat={chat} match={match} query={wanted} working={inFlight.includes(chat.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
    </Page>
  )
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', gap: 8 },
  filter: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: side, paddingVertical: 6 },
})
