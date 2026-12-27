import { router } from 'expo-router'
import { useState, useSyncExternalStore } from 'react'
import { FlatList, View } from 'react-native'
import { t } from '../../../../src/i18n'
import { agentOf, useAgents } from '../../../../src/lib/agents'
import { chatsOf, useConversations } from '../../chats'
import { waiting as needsAnswer } from '../../flow'
import { Label } from '../../ui/Label'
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
  const list = usePageList(false)
  const wanted = query.trim().toLocaleLowerCase()
  const has = (text: string) => text.toLocaleLowerCase().includes(wanted)
  // Someone may have removed the picked agent on another device.
  const agent = filter.agent && agents[filter.agent] ? filter.agent : undefined
  const narrowed = agent !== undefined || filter.unread
  return (
    <Page>
      <FlatList
        {...list}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 18, gap: 12, paddingBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Label accessibilityRole="header" kind="largeTitle" style={{ flex: 1 }}>{t('Chats')}</Label>
              <Round icon="filter" label={t('Filter chats')} marked={narrowed} onPress={() => router.push('/filter')} />
              {status?.workflows && <Round icon="workflow" marked={waiting} label={t('Workflows')} onPress={() => router.push('/workflows')} />}
            </View>
            <View style={{ backgroundColor: colors.fill, borderRadius: 15, paddingLeft: 12, gap: 8, flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="search" color={colors.muted} size={18} />
              <Field bare label={t('Search chats')} placeholder={t('Search')} value={query} onChangeText={setQuery}
                autoCapitalize="none" autoCorrect={false} returnKeyType="search" style={{ flex: 1, minHeight: 44, paddingVertical: 0 }} />
              {!!query && <Round size="float" kind="plain" icon="close" label={t('Close search')} onPress={() => setQuery('')} />}
            </View>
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
