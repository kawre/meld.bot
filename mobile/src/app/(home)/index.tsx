import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { BackHandler, Keyboard } from 'react-native'
import { t } from '../../../../src/i18n'
import { useAgents } from '../../../../src/lib/agents'
import { asksOf } from '../../../../src/lib/asks'
import { addGroup, cleanName, editGroup, type Group, LOOSE, move, placeOf, removeGroup, togglePin } from '../../../../src/lib/layout'
import { ask } from '../../ask'
import { chatsOf, useConversations } from '../../chats'
import { Crew, newGroupId } from '../../crew/Crew'
import { haptics } from '../../haptics'
import { Heading } from '../../ui/Heading'
import type { HeldAction } from '../../ui/held-types'
import { Page } from '../../ui/Page'
import { Round } from '../../ui/Round'

/** One row per agent: pinned ones and groups. All chats are in the second tab. */
export default function List() {
  const agents = useAgents()
  const { chats, mirror, working, status, arranged: [layout, change] } = useConversations()
  const { asks, jobs } = useSyncExternalStore(mirror.subscribe, mirror.read)
  const [editing, setEditing] = useState(false)

  const stateOf = (id: string) => {
    const own = chatsOf(chats, agents, id)
    const waiting = own.find((chat) => asksOf(asks, jobs, chat.id).some((ask) => ask.chat))
    return { chat: waiting ?? own[0], asking: Boolean(waiting), unread: own.some(({ unread }) => unread) }
  }
  function toggle(next: boolean) {
    haptics.chosen()
    Keyboard.dismiss()
    setEditing(next)
  }
  // Editing ends when leaving the tab and, on Android, also with the back button.
  useFocusEffect(useCallback(() => () => setEditing(false), []))
  useEffect(() => {
    if (!editing) return
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setEditing(false)
      return true
    })
    return () => listener.remove()
  }, [editing])

  const create = useCallback((agent: string) => {
    ask({
      title: t('New group'),
      action: t('Create'),
      onAnswer: (name) => change((now) => addGroup(now, newGroupId(), name, agent)),
    })
  }, [change])
  const groupActions = ({ id, name, collapsed }: Group): HeldAction[] => id === LOOSE ? [
    {
      title: collapsed ? t('Unfold') : t('Fold'),
      icon: collapsed ? 'chevronDown' : 'chevronRight',
      onPress: () => change((now) => editGroup(now, id, { collapsed: !collapsed })),
    },
  ] : [
    {
      title: t('Rename'),
      icon: 'rename',
      onPress: () => ask({ title: t('Rename'), action: t('Save'), value: name, onAnswer: (text) => change((now) => editGroup(now, id, { name: cleanName(text) })) }),
    },
    // Agents return to the default group, so nothing is lost and there is nothing to ask about.
    { title: t('Remove group'), icon: 'remove', destructive: true, onPress: () => change((now) => removeGroup(now, id)) },
  ]

  const agentActions = useCallback((id: string, any: boolean): HeldAction[] => {
    const place = placeOf(layout, id)
    const to = (where: string) => () => change((now) => move(now, id, where))
    const actions: HeldAction[] = [
      { title: t('New chat'), icon: 'newChat', onPress: () => router.push({ pathname: '/chat', params: { agent: id } }) },
    ]
    if (any) actions.push({ title: t('Previous chats'), icon: 'clock', onPress: () => router.push({ pathname: '/history', params: { agent: id } }) })
    return [
      ...actions,
      {
        title: place === 'pinned' ? t('Unpin') : t('Pin'),
        icon: place === 'pinned' ? 'unpin' : 'pin',
        onPress: () => change((now) => togglePin(now, id)),
      },
      {
        title: t('Move to group'),
        icon: 'moveToGroup',
        items: [
          ...layout.groups.map((group) => ({ title: group.name, checked: group.id === place, onPress: to(group.id) })),
          { title: t('New group'), icon: 'addGroup', onPress: () => create(id) },
        ],
      },
    ]
  }, [layout, change, create])

  return (
    <Page
      bar={
        <Heading title={t('Agents')} fixed>
          {editing ? <Round kind="strong" size="float" icon="check" label={t('Done')} onPress={() => toggle(false)} /> : <Round icon="edit" label={t('Edit groups')} onPress={() => toggle(true)} />}
          {!editing && status?.editable && <Round kind="strong" size="float" icon="add" label={t('New agent')} onPress={() => router.push('/agent')} />}
        </Heading>
      }
    >
      <Crew layout={layout} change={change} editing={editing} stateOf={stateOf} working={working} agentActions={agentActions} groupActions={groupActions} />
    </Page>
  )
}
