import { router } from 'expo-router'
import { useState, useSyncExternalStore } from 'react'
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native'
import { t } from '../../../../src/i18n'
import { agentOf, useAgents } from '../../../../src/lib/agents'
import { chatsOf, useConversations } from '../../chats'
import { waiting as needsAnswer } from '../../flow'
import { SearchField } from '../../ui/SearchField'
import { Heading } from '../../ui/Heading'
import { Icon } from '../../ui/Icon'
import { Field } from '../../ui/Field'
import { colors } from '../../theme'
import { Empty } from '../../ui/Empty'
import { Page, usePageList } from '../../ui/Page'
import { Spinner } from '../../ui/Spinner'
import { Round } from '../../ui/Round'
import { ChatRow } from '../../Rows'

/** Chats with all agents, newest first. Search covers their whole content and the agent's name. */
export default function Chats() {
  const agents = useAgents()
  const { mirror, status, chats, loaded, inFlight, filter, askRemove, actionsOf } = useConversations()
  const { runs } = useSyncExternalStore(mirror.subscribe, mirror.read)
  const waiting = runs.some(needsAnswer)
  const [query, setQuery] = useState('')
  const { width, height } = useWindowDimensions()
  const compact = height < 450 && width > 520
  const list = usePageList(false)
  const wanted = query.trim().toLocaleLowerCase()
  const has = (text: string) => text.toLocaleLowerCase().includes(wanted)
  // Someone may have removed the picked agent on another device.
  const agent = filter.agent && agents[filter.agent] ? filter.agent : undefined
  const narrowed = agent !== undefined || filter.unread
  const filterButton = (
    <Round kind={narrowed ? 'strong' : 'plain'} tint={narrowed ? colors.white : colors.tint} selected={narrowed}
      size="float" icon="filter" label={t('Filter chats')} onPress={() => router.push('/filter')} />
  )
  const heading = (
    <Heading title={t('Chats')} fixed={compact}>
      {compact && filterButton}
      {status?.workflows && <Round icon="workflow" marked={waiting} label={t('Workflows')} onPress={() => router.push('/workflows')} />}
      <Round kind="strong" size="float" icon="newChat" label={t('New chat')} onPress={() => router.push('/agents')} />
    </Heading>
  )
  return (
    <Page canvas>
      <FlatList
        {...list}
        ListHeaderComponent={
          <View style={styles.header}>
            {compact ? <SearchField label={t('Search chats')} value={query} onChange={setQuery}>{heading}</SearchField> : heading}
            {!compact && <View style={styles.search}>
              <Icon name="search" color={colors.muted} size={18} />
              <Field bare label={t('Search chats')} placeholder={t('Search chats')} value={query} onChangeText={setQuery}
                autoCapitalize="none" autoCorrect={false} returnKeyType="search" style={styles.field} />
              {!!query && <Round size="float" kind="plain" icon="close" label={t('Close search')} onPress={() => setQuery('')} />}
              {filterButton}
            </View>}
          </View>
        }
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

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, gap: 16, paddingBottom: 8 },
  search: { backgroundColor: colors.fill, borderRadius: 22, paddingLeft: 14, gap: 6, flexDirection: 'row', alignItems: 'center' },
  field: { flex: 1, minHeight: 44, paddingVertical: 0, marginLeft: 2 },
})
