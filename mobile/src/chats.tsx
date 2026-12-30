import { router } from 'expo-router'
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { Alert, AppState, Share } from 'react-native'
import { fromServer, t } from '../../src/i18n'
import { type Connection, forgetFacts, getMemory } from '../../src/lib/api'
import { factsOnlyFrom } from '../../src/lib/facts'
import type { Mirror } from '../../src/lib/mirror'
import { hasOutcome, moved, nameOf, orderWith, rowsOf, treeOf } from '../../src/lib/threads'
import { useChats } from '../../src/lib/useChats'
import type { Chat } from '../../src/types'
import { haptics } from './haptics'
import type { Command } from './ui/held-types'
import type { Server } from './servers'

/** `leaves` means that the action takes the user elsewhere, so a sheet with it closes first. */
export type ChatAction = Command & { leaves?: boolean }

/** Opens the chat screen on a thread that begins with the first message. */
export const newThread = () => router.push({ pathname: '/chat', params: { fresh: '1' } })
/** The same for one that hangs under another thread. */
const newThreadUnder = (under: string) => router.navigate({ pathname: '/chat', params: { fresh: '1', under } })

type Value = ReturnType<typeof useChats> & {
  mirror: Mirror
  setStatus: Mirror['setStatus']
  /** The open server. */
  server: Server
  /** Address and code of the open server, for requests outside the mirror. */
  connection: Connection
  /** Asks for confirmation and deletes the chat. */
  askRemove(chat: Chat, onRemoved?: () => void): void
  /** Chat actions, the same in the sheet of an open chat and on the list. */
  actionsOf(chat: Chat, onRemoved?: () => void): ChatAction[]
}

const Context = createContext<Value | null>(null)

const onProblem = (message: string) => Alert.alert(t('Something went wrong'), message)
const subscribe = (listener: () => void) => {
  const change = AppState.addEventListener('change', listener)
  return () => change.remove()
}
const isPresent = () => AppState.currentState === 'active'

/** Chats shared by the list and the chat screen. */
export function ChatsProvider({ server, mirror, connection, children }: { server: Server; mirror: Mirror; connection: Connection; children: ReactNode }) {
  // A missing account or a limit is described by the reply itself, so we do not interrupt the chat with another screen.
  const state = useChats(mirror, { present: useSyncExternalStore(subscribe, isPresent), onProblem })
  const { chats, main, status, inFlight, reporting, canNest, arrange, remove, archive, report, startFresh } = state
  const tree = useMemo(() => treeOf(chats), [chats])
  const links = rowsOf(tree).map(({ chat, under }) => `${under?.id ?? ''}/${chat.id}`).join(' ')

  // Stable functions: list rows are not redrawn with every word of a reply.
  const latest = useRef({ main, tree, remove, arrange, archive, report, startFresh })
  useEffect(() => {
    latest.current = { main, tree, remove, arrange, archive, report, startFresh }
  })
  const canForget = Boolean(status?.notes)
  const askRemove = useCallback((chat: Chat, onRemoved?: () => void) => {
    Alert.alert(t('Delete the thread?'), chat.title, [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Delete'),
        style: 'destructive',
        onPress: () => {
          latest.current.remove(chat)
          onRemoved?.()
          if (canForget) void askForget(chat, connection)
        },
      },
    ])
  }, [canForget, connection])
  const busy = [...inFlight, ...reporting].join(' ')
  const actionsOf = useCallback((chat: Chat, onRemoved?: () => void): ChatAction[] => {
    if (chat.main) {
      return chat.messages.length === 0 ? [] : [
        { title: t('Share'), icon: 'share', onPress: () => share(chat) },
        { title: t('Start afresh'), icon: 'newChat', leaves: true, onPress: () => Alert.alert(t('Start afresh'), t('Move this talk to a thread?'), [
          { text: t('Cancel'), style: 'cancel' },
          { text: t('Start afresh'), onPress: () => latest.current.startFresh() },
        ]) },
      ]
    }
    const pairs = links.split(' ').map((link) => link.split('/'))
    const under = pairs.find(([, id]) => id === chat.id)?.[0]
    const ids = pairs.flatMap(([above, id]) => (above === under ? [id] : []))
    const at = ids.indexOf(chat.id)
    const move = (to: number) => latest.current.arrange(orderWith(latest.current.tree, moved(ids, chat.id, to)))
    return [
      ...(hasOutcome(chat) && !busy.split(' ').includes(chat.id) ? [{ title: t('Send the outcome to the main chat'), icon: 'toMain' as const, leaves: true, onPress: () => void sendOutcome(chat) }] : []),
      { title: t('Name, icon and purpose'), icon: 'edit', leaves: true, onPress: () => router.push({ pathname: '/talk', params: { chat: chat.id, look: '1' } }) },
      ...(canNest ? [
        ...(chat.archived ? [] : [{ title: t('New thread under this one'), icon: 'add' as const, leaves: true, onPress: () => newThreadUnder(chat.id) }]),
        { title: t('Move under another thread'), icon: 'fromMain' as const, leaves: true, onPress: () => router.push({ pathname: '/talk', params: { chat: chat.id, place: '1' } }) },
      ] : []),
      ...(at > 0 ? [{ title: t('Move up'), icon: 'chevronUp' as const, onPress: () => move(at - 1) }] : []),
      ...(at >= 0 && at < ids.length - 1 ? [{ title: t('Move down'), icon: 'chevronDown' as const, onPress: () => move(at + 1) }] : []),
      ...(canForget ? [{ title: t('Notes'), icon: 'memory' as const, leaves: true, onPress: () => router.push({ pathname: '/talk', params: { chat: chat.id, notes: '1' } }) }] : []),
      { title: t('Share'), icon: 'share', onPress: () => share(chat) },
      { title: chat.archived ? t('Take out of the archive') : t('Archive'), icon: chat.archived ? 'unarchive' : 'archive', onPress: () => {
        latest.current.archive(chat, !chat.archived)
        if (!chat.archived) onRemoved?.()
      } },
      { title: t('Delete'), icon: 'remove', destructive: true, onPress: () => askRemove(chat, onRemoved) },
    ]
  }, [askRemove, busy, canForget, canNest, links])
  async function sendOutcome(chat: Chat) {
    if (!await latest.current.report(chat)) return
    haptics.finished()
    const { main } = latest.current
    Alert.alert(t('The outcome is in the main chat'), undefined, [
      { text: t('Close'), style: 'cancel' },
      { text: t('Open'), onPress: () => main && router.navigate({ pathname: '/chat', params: { id: main.id } }) },
    ])
  }

  return <Context value={{ ...state, mirror, server, connection, setStatus: mirror.setStatus, askRemove, actionsOf }}>{children}</Context>
}

async function askForget(chat: Chat, connection: Connection) {
  const facts = factsOnlyFrom(await getMemory(connection).catch(() => undefined), chat.id).map(({ text }) => text)
  if (facts.length === 0) return
  Alert.alert(t('Meld Bot still remembers this from the thread'), facts.map((fact) => `• ${fact}`).join('\n'), [
    { text: t('Leave'), style: 'cancel' },
    { text: t('Forget'), style: 'destructive', onPress: () => void forgetFacts(facts, connection).catch((error: Error) => onProblem(fromServer(error.message))) },
  ])
}

/** The system share sheet for the whole chat as text, without progress notes. */
function share(chat: Chat) {
  const title = nameOf(chat)
  const message = chat.messages
    .filter(({ text, step }) => text && !step)
    .map(({ role, text }) => `${role === 'user' ? t('You') : 'Meld Bot'}: ${text}`)
    .join('\n\n')
  void Share.share({ title, message }).catch(() => {})
}

export function useConversations() {
  const value = use(Context)
  if (!value) throw new Error('ChatsProvider is missing')
  return value
}
