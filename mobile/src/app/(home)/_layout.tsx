import { useFocusEffect } from 'expo-router'
import { NativeTabs } from 'expo-router/native-tabs'
import { useCallback } from 'react'
import { useConversations } from '../../chats'
import { colors } from '../../theme'
import { SteadyTop } from '../../ui/insets'

const { Trigger } = NativeTabs

/** Systemowy pasek na dole, od iOS 26 ze szkła. Rozmowa otwiera się nad nim, więc go tam nie ma. */
export default function Home() {
  const { open } = useConversations()
  // Tu żadna rozmowa nie jest otwarta, więc odpowiedź, która teraz przyjdzie, będzie nieprzeczytana.
  useFocusEffect(useCallback(() => open(null), []))
  return (
    <SteadyTop>
      <NativeTabs
        tintColor={colors.ink}
        iconColor={colors.ink}
        labelStyle={{ color: colors.ink }}
        backgroundColor={colors.raised}
        indicatorColor={colors.mine}
        labelVisibilityMode="labeled"
      >
        {/* Ikony są z Lucide, jak na komputerze. */}
        <Trigger name="index">
          <Trigger.Icon src={require('../../../assets/tabs/agents.png')} renderingMode="template" />
          <Trigger.Label>Agenci</Trigger.Label>
        </Trigger>
        <Trigger name="rozmowy">
          <Trigger.Icon src={require('../../../assets/tabs/chats.png')} renderingMode="template" />
          <Trigger.Label>Rozmowy</Trigger.Label>
        </Trigger>
        <Trigger name="serwery">
          <Trigger.Icon src={require('../../../assets/tabs/servers.png')} renderingMode="template" />
          <Trigger.Label>Serwery</Trigger.Label>
        </Trigger>
      </NativeTabs>
    </SteadyTop>
  )
}
