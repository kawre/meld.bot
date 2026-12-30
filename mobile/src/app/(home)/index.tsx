import { router } from 'expo-router'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { SectionList, StyleSheet } from 'react-native'
import { t } from '../../../../src/i18n'
import { asksOf } from '../../../../src/lib/asks'
import { nameOf, threadsOf } from '../../../../src/lib/threads'
import type { Chat } from '../../../../src/types'
import { newThread, useConversations } from '../../chats'
import { waiting as needsAnswer } from '../../flow'
import { ChatDivider, MainCard, ThreadRow, ThreadsHead } from '../../Rows'
import { searchPreview } from '../../summary'
import { Bar } from '../../ui/Bar'
import { Button } from '../../ui/Button'
import { Empty } from '../../ui/Empty'
import { Page, usePageList } from '../../ui/Page'
import { Round } from '../../ui/Round'
import { SearchField } from '../../ui/SearchField'
import { Spinner } from '../../ui/Spinner'

type Found = { chat: Chat; match?: string }

/** The main chat on top and side threads below, in the user's own order. Search covers their whole content. */
export default function Home() {
  const { mirror, status, chats, main, loaded, inFlight, askRemove, actionsOf } = useConversations()
  const { runs, asks, jobs } = useSyncExternalStore(mirror.subscribe, mirror.read)
  const waiting = runs.some(needsAnswer)
  const [query, setQuery] = useState('')
  const [unfolded, unfold] = useState(false)
  const list = usePageList()
  const wanted = query.trim().toLocaleLowerCase()
  const threads = useMemo(() => threadsOf(chats), [chats])
  const archived = useMemo(() => threadsOf(chats, true), [chats])
  const sections = useMemo<{ title?: string; linked?: boolean; data: Found[] }[]>(() => {
    if (!wanted) {
      return [
        ...(threads.length > 0 ? [{ title: t('Threads'), linked: Boolean(main), data: threads.map((chat) => ({ chat })) }] : []),
        ...(unfolded && archived.length > 0 ? [{ title: t('Archived'), data: archived.map((chat) => ({ chat })) }] : []),
      ]
    }
    const data = chats.flatMap<Found>((chat) => {
      if (nameOf(chat).toLocaleLowerCase().includes(wanted)) return [{ chat }]
      const match = searchPreview(chat, wanted)
      return match === undefined ? [] : [{ chat, match }]
    }).sort((a, b) => b.chat.updatedAt - a.chat.updatedAt)
    return data.length > 0 ? [{ data }] : []
  }, [chats, main, threads, archived, unfolded, wanted])
  const asking = (chat: Chat) => asksOf(asks, jobs, chat.id).some((ask) => ask.chat)
  return (
    <Page
      bar={
        <SearchField label={t('Search chats')} value={query} onChange={setQuery}>
          <Bar
            title="Meld Bot"
            left={status?.workflows && <Round icon="workflow" marked={waiting} label={t('Workflows')} onPress={() => router.push('/workflows')} />}
            reserveSearch
            right={<Round icon="newChat" label={t('New thread')} onPress={newThread} />}
          />
        </SearchField>
      }
    >
      <SectionList
        {...list}
        sections={sections}
        keyExtractor={({ chat }) => chat.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        ItemSeparatorComponent={wanted ? ChatDivider : undefined}
        ListHeaderComponent={main && !wanted ? <MainCard chat={main} asking={asking(main)} working={inFlight.includes(main.id)} actions={actionsOf(main)} /> : undefined}
        renderSectionHeader={({ section: { title, linked } }) => (title ? <ThreadsHead title={title} linked={Boolean(linked)} /> : null)}
        ListFooterComponent={!wanted && archived.length > 0 ? (
          <Button kind="quiet" size="medium" icon="archive" label={`${t('Archived')} · ${archived.length}`} expanded={unfolded} style={styles.fold} onPress={() => unfold(!unfolded)} />
        ) : undefined}
        ListEmptyComponent={
          !loaded ? <Spinner caption size="large" label={t('Loading chats…')} />
          : wanted ? <Empty icon="search" text={t('No results')} />
          : <Empty icon="chats" text={t('Threads are for matters you come back to, like the stock market or a trip. Each has its own purpose and stays here.')} />
        }
        renderItem={({ item: { chat, match }, index, section }) => <ThreadRow chat={chat} match={match} line={section.linked ? (index < section.data.length - 1 ? 'through' : 'end') : undefined} query={wanted} asking={asking(chat)} working={inFlight.includes(chat.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
    </Page>
  )
}

const styles = StyleSheet.create({
  fold: { alignSelf: 'center', marginTop: 12 },
})
