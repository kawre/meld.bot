import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { BackHandler, Keyboard } from 'react-native'
import { useAgents } from '../../../../src/lib/agents'
import { addGroup, cleanName, editGroup, type Group, LOOSE, move, placeOf, removeGroup, togglePin } from '../../../../src/lib/layout'
import { ask } from '../../ask'
import { chatsOf, useConversations } from '../../chats'
import { Crew, newGroupId } from '../../crew/Crew'
import { haptics } from '../../haptics'
import { Bar } from '../../ui/Bar'
import type { HeldAction } from '../../ui/held-types'
import { Page } from '../../ui/Page'
import { Round } from '../../ui/Round'

/** Jeden wiersz na agenta: przypięci i grupy. Wszystkie rozmowy są w drugiej zakładce. */
export default function List() {
  const agents = useAgents()
  const { chats, working, status, arranged: [layout, change] } = useConversations()
  const [editing, setEditing] = useState(false)

  const stateOf = (id: string) => {
    const own = chatsOf(chats, agents, id)
    return { chat: own[0], unread: own.some(({ unread }) => unread) }
  }
  function toggle(next: boolean) {
    haptics.chosen()
    Keyboard.dismiss()
    setEditing(next)
  }
  // Edycja kończy się razem z wyjściem z zakładki, a na Androidzie także przyciskiem wstecz.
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
      title: 'Nowa grupa',
      action: 'Utwórz',
      onAnswer: (name) => change((now) => addGroup(now, newGroupId(), name, agent)),
    })
  }, [change])
  const groupActions = ({ id, name, collapsed }: Group): HeldAction[] => id === LOOSE ? [
    {
      title: collapsed ? 'Rozwiń' : 'Zwiń',
      icon: collapsed ? 'chevronDown' : 'chevronRight',
      onPress: () => change((now) => editGroup(now, id, { collapsed: !collapsed })),
    },
  ] : [
    {
      title: 'Zmień nazwę',
      icon: 'rename',
      onPress: () => ask({ title: 'Zmień nazwę', action: 'Zapisz', value: name, onAnswer: (text) => change((now) => editGroup(now, id, { name: cleanName(text) })) }),
    },
    // Agenci wracają do domyślnej grupy, więc nic nie ginie i nie ma o co pytać.
    { title: 'Usuń grupę', icon: 'remove', destructive: true, onPress: () => change((now) => removeGroup(now, id)) },
  ]

  const agentActions = useCallback((id: string, any: boolean): HeldAction[] => {
    const place = placeOf(layout, id)
    const to = (where: string) => () => change((now) => move(now, id, where))
    const actions: HeldAction[] = [
      { title: 'Nowa rozmowa', icon: 'newChat', onPress: () => router.push({ pathname: '/chat', params: { agent: id } }) },
    ]
    if (any) actions.push({ title: 'Poprzednie rozmowy', icon: 'clock', onPress: () => router.push({ pathname: '/history', params: { agent: id } }) })
    return [
      ...actions,
      {
        title: place === 'pinned' ? 'Odepnij' : 'Przypnij',
        icon: place === 'pinned' ? 'unpin' : 'pin',
        onPress: () => change((now) => togglePin(now, id)),
      },
      {
        title: 'Przenieś do grupy',
        icon: 'moveToGroup',
        items: [
          ...layout.groups.map((group) => ({ title: group.name, checked: group.id === place, onPress: to(group.id) })),
          { title: 'Nowa grupa', icon: 'addGroup', onPress: () => create(id) },
        ],
      },
    ]
  }, [layout, change, create])

  return (
    <Page
      bar={
        <Bar
          title="Agenci"
          left={editing ? <Round icon="check" label="Gotowe" onPress={() => toggle(false)} /> : <Round icon="edit" label="Edytuj grupy" onPress={() => toggle(true)} />}
          right={!editing && status?.editable && <Round icon="add" label="Nowy agent" onPress={() => router.push('/agent')} />}
        />
      }
    >
      <Crew layout={layout} change={change} editing={editing} stateOf={stateOf} working={working} agentActions={agentActions} groupActions={groupActions} />
    </Page>
  )
}
