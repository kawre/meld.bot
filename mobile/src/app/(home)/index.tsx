import { router } from 'expo-router'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { SectionList, StyleSheet } from 'react-native'
import { t } from '../../../../src/i18n'
import { asksOf } from '../../../../src/lib/asks'
import { nameOf, pathTo, rowsOf, threadsOf, treeOf, type TreeRow } from '../../../../src/lib/threads'
import type { Chat } from '../../../../src/types'
import { newThread, useConversations } from '../../chats'
import { waiting as needsAnswer } from '../../flow'
import { foldedThreads } from '../../look'
import { ChatDivider, MainCard, ThreadRow, ThreadsHead } from '../../Rows'
import { searchPreview } from '../../summary'
import { Bar } from '../../ui/Bar'
import { Button } from '../../ui/Button'
import { Empty } from '../../ui/Empty'
import { Page, usePageList } from '../../ui/Page'
import { Round } from '../../ui/Round'
import { SearchField } from '../../ui/SearchField'
import { Spinner } from '../../ui/Spinner'

type Found = { chat: Chat; match?: string; row?: TreeRow }

const placed = (row: TreeRow): Found => ({ chat: row.chat, row })

/** The main chat on top and the tree of side threads below, in the user's own order. Search covers their whole content. */
export default function Home() {
  const { mirror, status, chats, active, main, loaded, inFlight, askRemove, actionsOf } = useConversations()
  const { runs, asks, jobs } = useSyncExternalStore(mirror.subscribe, mirror.read)
  const waiting = runs.some(needsAnswer)
  const [query, setQuery] = useState('')
  const [unfolded, unfold] = useState(false)
  const list = usePageList()
  const wanted = query.trim().toLocaleLowerCase()
  const folded = useSyncExternalStore(foldedThreads.subscribe, foldedThreads.read)
  const threads = useMemo(() => rowsOf(treeOf(chats), folded), [chats, folded])
  const old = useMemo(() => rowsOf(treeOf(chats, true), folded), [chats, folded])
  const archived = threadsOf(chats, true).length
  const activeId = active?.id
  useEffect(() => {
    if (activeId) foldedThreads.unfold(pathTo(chats, activeId))
  }, [activeId])
  const sections = useMemo<{ title?: string; data: Found[] }[]>(() => {
    if (!wanted) {
      return [
        ...(threads.length > 0 ? [{ title: t('Threads'), data: threads.map(placed) }] : []),
        ...(unfolded && old.length > 0 ? [{ title: t('Archived'), data: old.map(placed) }] : []),
      ]
    }
    const data = chats.flatMap<Found>((chat) => {
      if (nameOf(chat).toLocaleLowerCase().includes(wanted)) return [{ chat }]
      const match = searchPreview(chat, wanted)
      return match === undefined ? [] : [{ chat, match }]
    }).sort((a, b) => b.chat.updatedAt - a.chat.updatedAt)
    return data.length > 0 ? [{ data }] : []
  }, [chats, threads, old, unfolded, wanted])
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
        renderSectionHeader={({ section: { title } }) => (title ? <ThreadsHead title={title} /> : null)}
        ListFooterComponent={!wanted && archived > 0 ? (
          <Button kind="quiet" size="medium" icon="archive" label={`${t('Archived')} · ${archived}`} expanded={unfolded} style={styles.fold} onPress={() => unfold(!unfolded)} />
        ) : undefined}
        ListEmptyComponent={
          !loaded ? <Spinner caption size="large" label={t('Loading chats…')} />
          : wanted ? <Empty icon="search" text={t('No results')} />
          : <Empty icon="chats" text={t('Threads are for matters you come back to, like the stock market or a trip. Each has its own purpose and stays here.')} />
        }
        renderItem={({ item: { chat, match, row } }) => <ThreadRow chat={chat} match={match} row={row} folded={row && folded.includes(chat.id)} query={wanted} asking={asking(chat)} working={inFlight.includes(chat.id)} onRemove={askRemove} actionsOf={actionsOf} />}
      />
    </Page>
  )
}

const styles = StyleSheet.create({
  fold: { alignSelf: 'center', marginTop: 12 },
})
