import { useFocusEffect } from 'expo-router'
import { NativeTabs } from 'expo-router/native-tabs'
import { useCallback } from 'react'
import { useConversations } from '../../chats'
import { openServers } from '../../connect/open'
import { colors } from '../../theme'

const { Trigger } = NativeTabs

/** Systemowy pasek na dole, od iOS 26 ze szkła. Rozmowa otwiera się nad nim, więc go tam nie ma. */
export default function Home() {
  const { open } = useConversations()
  // Tu żadna rozmowa nie jest otwarta, więc odpowiedź, która teraz przyjdzie, będzie nieprzeczytana.
  useFocusEffect(useCallback(() => open(null), []))
  return (
    <NativeTabs
      tintColor={colors.ink}
      iconColor={colors.ink}
      labelStyle={{ color: colors.ink }}
      backgroundColor={colors.raised}
      indicatorColor={colors.mine}
      labelVisibilityMode="labeled"
    >
      <Trigger name="(agenci)">
        <Trigger.Icon sf="person.2" md="group" />
        <Trigger.Label>Agenci</Trigger.Label>
      </Trigger>
      <Trigger name="rozmowy">
        <Trigger.Icon sf="bubble.left.and.bubble.right" md="forum" />
        <Trigger.Label>Rozmowy</Trigger.Label>
      </Trigger>
      <Trigger name="szukaj">
        <Trigger.Icon sf="magnifyingglass" md="search" />
        <Trigger.Label>Szukaj</Trigger.Label>
      </Trigger>
      {/* Wyłączona zakładka nie zmienia ekranu, ale zgłasza dotknięcie, więc otwiera arkusz. */}
      <Trigger name="serwery" disabled listeners={{ tabPress: () => openServers() }}>
        <Trigger.Icon sf="server.rack" md="dns" />
        <Trigger.Label>Serwery</Trigger.Label>
      </Trigger>
    </NativeTabs>
  )
}
